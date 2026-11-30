// Apoio dos testes T1–T14: repositório em memória, chat falso e cenário
// padrão. É o que permite rodar o escalonamento inteiro SEM REDE, com o
// VoiceProvider fake devolvendo os eventos na ordem que o teste quiser.

import type { ChatProvider, MensagemChat, RefMensagem } from "@/lib/domain/ports/chat";
import type { EventoChat, RequisicaoCrua } from "@/lib/domain/ports/eventos";
import type {
  AcionamentoReg,
  CoberturaAtual,
  EscalonamentoRepo,
  EventoReg,
  NovoAcionamentoReg,
  PessoaRef,
  PoliticaInfo,
  SeveridadeAc,
  TentativaReg,
} from "@/lib/domain/ports/repositorio";
import { EscalonamentoService } from "@/lib/services/escalonamento";
import { FakeVoiceProvider } from "@/lib/providers/fake/voice";
import { dataBrt, TZ } from "./fixtures";

// ───────────────────────── turno em memória ─────────────────────────

export interface SubstituicaoMem {
  papel: "PRIMARIO" | "SECUNDARIO";
  pessoaEntrouId: string;
  inicio: Date;
  fim: Date;
}

export interface TurnoMem {
  id: string;
  jornadaId: string;
  primarioId: string;
  secundarioId: string;
  inicio: Date;
  fim: Date;
  substituicoes: SubstituicaoMem[];
}

function efetivos(turno: TurnoMem, instante: Date): { primarioId: string; secundarioId: string } {
  let primarioId = turno.primarioId;
  let secundarioId = turno.secundarioId;
  for (const s of turno.substituicoes) {
    if (instante >= s.inicio && instante < s.fim) {
      if (s.papel === "PRIMARIO") primarioId = s.pessoaEntrouId;
      else secundarioId = s.pessoaEntrouId;
    }
  }
  return { primarioId, secundarioId };
}

// ───────────────────────── repositório em memória ─────────────────────────

export class MemoriaRepo implements EscalonamentoRepo {
  acionamentos = new Map<string, AcionamentoReg>();
  eventosPorAcionamento = new Map<string, EventoReg[]>();
  tentativas: TentativaReg[] = [];
  pessoas = new Map<string, PessoaRef>();
  politicas = new Map<string, PoliticaInfo>();
  turnos = new Map<string, TurnoMem>();
  chavesWebhook = new Set<string>();
  fechado = false;
  private seq = 0;

  async criar(dados: NovoAcionamentoReg): Promise<AcionamentoReg> {
    const ac: AcionamentoReg = {
      ...dados,
      id: `ac-${++this.seq}`,
      reconhecidoEm: null,
      reconhecidoPorId: null,
      encerradoEm: null,
      pessoaId: null,
      slackChannelId: null,
      slackMessageTs: null,
    };
    this.acionamentos.set(ac.id, ac);
    return { ...ac };
  }

  async buscar(id: string): Promise<AcionamentoReg | null> {
    const ac = this.acionamentos.get(id);
    return ac ? { ...ac } : null;
  }

  async buscarPorDedup(dedupKey: string, desde: Date): Promise<AcionamentoReg | null> {
    const candidatos = [...this.acionamentos.values()]
      .filter((a) => a.dedupKey === dedupKey && a.abertoEm >= desde)
      .sort((a, b) => b.abertoEm.getTime() - a.abertoEm.getTime());
    return candidatos[0] ? { ...candidatos[0] } : null;
  }

  async atualizar(id: string, patch: Partial<AcionamentoReg>): Promise<AcionamentoReg> {
    const ac = this.acionamentos.get(id);
    if (!ac) throw new Error(`acionamento ${id} não existe`);
    Object.assign(ac, patch, { id: ac.id });
    return { ...ac };
  }

  async ackAtomico(
    id: string,
    pessoaId: string,
    quando: Date
  ): Promise<{ aplicado: boolean; acionamento: AcionamentoReg }> {
    const ac = this.acionamentos.get(id);
    if (!ac) throw new Error(`acionamento ${id} não existe`);
    if (ac.status !== "ABERTO" && ac.status !== "NAO_ATENDIDO") {
      return { aplicado: false, acionamento: { ...ac } };
    }
    Object.assign(ac, {
      status: "RECONHECIDO",
      reconhecidoEm: quando,
      reconhecidoPorId: pessoaId,
      pessoaId,
      proximaEscalacaoEm: null,
    });
    return { aplicado: true, acionamento: { ...ac } };
  }

  async claimVencidos(agora: Date, lease: Date): Promise<AcionamentoReg[]> {
    // Seção síncrona única: equivale ao SELECT ... FOR UPDATE SKIP LOCKED —
    // duas chamadas concorrentes nunca recebem o mesmo registro (T14).
    const vencidos = [...this.acionamentos.values()].filter(
      (a) => a.status === "ABERTO" && a.proximaEscalacaoEm !== null && a.proximaEscalacaoEm <= agora
    );
    for (const a of vencidos) a.proximaEscalacaoEm = lease;
    return vencidos.map((a) => ({ ...a }));
  }

  async politica(id: string): Promise<PoliticaInfo | null> {
    return this.politicas.get(id) ?? null;
  }

  async politicaPara(severidade: SeveridadeAc, jornadaId: string | null): Promise<PoliticaInfo | null> {
    const candidatas = [...this.politicas.values()].filter((p) => p.severidades.includes(severidade));
    const daJornada = jornadaId ? candidatas.find((p) => p.jornadaId === jornadaId) : undefined;
    return daJornada ?? candidatas.find((p) => p.jornadaId === null) ?? candidatas[0] ?? null;
  }

  async coberturaEm(instante: Date): Promise<CoberturaAtual | null> {
    for (const turno of this.turnos.values()) {
      if (instante >= turno.inicio && instante < turno.fim) {
        const e = efetivos(turno, instante);
        return { turnoId: turno.id, jornadaId: turno.jornadaId, ...e };
      }
    }
    return null;
  }

  async efetivosDoTurno(turnoId: string, instante: Date) {
    const turno = this.turnos.get(turnoId);
    return turno ? efetivos(turno, instante) : null;
  }

  async pessoa(id: string): Promise<PessoaRef | null> {
    return this.pessoas.get(id) ?? null;
  }

  async pessoaPorEmail(email: string): Promise<PessoaRef | null> {
    return [...this.pessoas.values()].find((p) => p.email === email.toLowerCase()) ?? null;
  }

  async mesFechado(): Promise<boolean> {
    return this.fechado;
  }

  async registrarEvento(acionamentoId: string, evento: EventoReg): Promise<void> {
    const lista = this.eventosPorAcionamento.get(acionamentoId) ?? [];
    lista.push(evento);
    this.eventosPorAcionamento.set(acionamentoId, lista);
  }

  async eventos(acionamentoId: string): Promise<EventoReg[]> {
    return [...(this.eventosPorAcionamento.get(acionamentoId) ?? [])];
  }

  async registrarTentativa(t: Omit<TentativaReg, "id">): Promise<TentativaReg> {
    const tentativa: TentativaReg = { ...t, id: `t-${++this.seq}` };
    this.tentativas.push(tentativa);
    return { ...tentativa };
  }

  async atualizarTentativa(id: string, patch: Partial<TentativaReg>): Promise<void> {
    const t = this.tentativas.find((x) => x.id === id);
    if (t) Object.assign(t, patch, { id: t.id });
  }

  async tentativaPorChamada(provider: string, chamadaId: string): Promise<TentativaReg | null> {
    const candidatas = this.tentativas
      .filter((t) => t.provider === provider && t.providerMessageId === chamadaId)
      .sort((a, b) => b.enviadoEm.getTime() - a.enviadoEm.getTime());
    return candidatas[0] ? { ...candidatas[0] } : null;
  }

  async idempotente(provider: string, chave: string): Promise<boolean> {
    const k = `${provider}:${chave}`;
    if (this.chavesWebhook.has(k)) return false;
    this.chavesWebhook.add(k);
    return true;
  }

  // açúcar para os testes
  eventosDoTipo(acionamentoId: string, tipo: EventoReg["tipo"]): EventoReg[] {
    return (this.eventosPorAcionamento.get(acionamentoId) ?? []).filter((e) => e.tipo === tipo);
  }
}

// ───────────────────────── chat falso ─────────────────────────

export class FakeChatProvider implements ChatProvider {
  readonly nome = "fakechat";
  publicadas: Array<{ canal: string; mensagem: MensagemChat }> = [];
  atualizadas: Array<{ ref: RefMensagem; mensagem: MensagemChat }> = [];
  threads: string[] = [];
  foraDoAr = false;
  emailPorUsuario = new Map<string, string>();
  private seq = 0;

  async publicar(canal: string, mensagem: MensagemChat): Promise<RefMensagem> {
    if (this.foraDoAr) throw new Error("slack_fora_do_ar");
    this.publicadas.push({ canal, mensagem });
    return { canalId: "C-fake", ts: `ts-${++this.seq}` };
  }

  async atualizar(ref: RefMensagem, mensagem: MensagemChat): Promise<void> {
    if (this.foraDoAr) throw new Error("slack_fora_do_ar");
    this.atualizadas.push({ ref, mensagem });
  }

  async responderThread(_ref: RefMensagem, texto: string): Promise<void> {
    if (this.foraDoAr) throw new Error("slack_fora_do_ar");
    this.threads.push(texto);
  }

  verificarAssinatura(req: RequisicaoCrua): boolean {
    return req.headers["x-fakechat-signature"] === "ok";
  }

  traduzirWebhook(req: RequisicaoCrua): EventoChat {
    const corpo = JSON.parse(req.corpo) as {
      acao: "ASSUMIR" | "ESCALAR" | "ENCERRAR";
      acionamentoId: string;
      usuario: string;
      clique: string;
    };
    return {
      tipo: "ACAO",
      acao: corpo.acao,
      acionamentoId: corpo.acionamentoId,
      usuarioChatId: corpo.usuario,
      chaveIdempotencia: `${corpo.usuario}:${corpo.acao}:${corpo.acionamentoId}:${corpo.clique}`,
    };
  }

  async emailDoUsuario(usuarioChatId: string): Promise<string | null> {
    return this.emailPorUsuario.get(usuarioChatId) ?? null;
  }
}

// ───────────────────────── cenário padrão ─────────────────────────

export class Relogio {
  agora: Date;
  constructor(inicio: Date) {
    this.agora = inicio;
  }
  avancarMin(min: number): void {
    this.agora = new Date(this.agora.getTime() + min * 60_000);
  }
  fn = (): Date => this.agora;
}

export interface Cenario {
  repo: MemoriaRepo;
  voz: FakeVoiceProvider;
  chat: FakeChatProvider;
  relogio: Relogio;
  servico: EscalonamentoService;
}

export const CARLOS = { id: "p-carlos", nome: "Carlos Henrique", email: "carlos@appmax.com.br", telefone: "+5551990000001", podeAcionar: true };
export const RAFAEL = { id: "p-rafael", nome: "Rafael Souza", email: "rafael@appmax.com.br", telefone: "+5551990000002", podeAcionar: true };
export const LUCAS = { id: "p-lucas", nome: "Lucas Wuerdig", email: "lucas.wuerdig@appmax.com.br", telefone: "+5551990000003", podeAcionar: true };
export const DENYSON = { id: "p-denyson", nome: "Denyson Melo", email: "denyson@appmax.com.br", telefone: "+5551990000004", podeAcionar: true };

/** 20:00 de uma terça, dentro do turno 19:00–23:00. */
export const INICIO_PADRAO = dataBrt("2026-12-01T20:00:00");

export function cenario(opts?: { semTurno?: boolean; semChat?: boolean }): Cenario {
  const repo = new MemoriaRepo();
  const voz = new FakeVoiceProvider();
  const chat = new FakeChatProvider();
  const relogio = new Relogio(INICIO_PADRAO);

  for (const p of [CARLOS, RAFAEL, LUCAS, DENYSON]) repo.pessoas.set(p.id, { ...p });
  chat.emailPorUsuario.set("U-carlos", CARLOS.email);
  chat.emailPorUsuario.set("U-rafael", RAFAEL.email);

  if (!opts?.semTurno) {
    repo.turnos.set("turno-1", {
      id: "turno-1",
      jornadaId: "j-semana",
      primarioId: CARLOS.id,
      secundarioId: RAFAEL.id,
      inicio: dataBrt("2026-12-01T19:00:00"),
      fim: dataBrt("2026-12-01T23:00:00"),
      substituicoes: [],
    });
  }

  // Política padrão do time (seção 5 do PRD), sem o nível de canal para
  // manter os tempos dos testes legíveis — T10 cobre o esgotamento.
  repo.politicas.set("pol-padrao", {
    id: "pol-padrao",
    nome: "Padrão Engenharia",
    severidades: ["P0", "P1"],
    jornadaId: null,
    repeticoes: 1,
    niveis: [
      { ordem: 1, alvoTipo: "PRIMARIO", alvoPessoaId: null, alvoCanal: null, canais: ["VOZ", "SLACK"], esperaMinutos: 10, tentativasVoz: 2 },
      { ordem: 2, alvoTipo: "SECUNDARIO", alvoPessoaId: null, alvoCanal: null, canais: ["VOZ", "SLACK"], esperaMinutos: 10, tentativasVoz: 2 },
      { ordem: 3, alvoTipo: "PESSOA", alvoPessoaId: LUCAS.id, alvoCanal: null, canais: ["VOZ", "SLACK"], esperaMinutos: 10, tentativasVoz: 2 },
    ],
  });

  const servico = new EscalonamentoService({
    repo,
    voz: () => voz,
    chat: () => (opts?.semChat ? null : chat),
    mensagens: () => null,
    agora: relogio.fn,
    baseUrl: "http://teste.local",
    canalSlack: "#eng-plantao",
    canalLideranca: "#eng-plantao-critico",
    timezone: TZ,
  });

  return { repo, voz, chat, relogio, servico };
}

export function aberturaPadrao(extra?: Partial<Parameters<EscalonamentoService["abrir"]>[0]>) {
  return {
    severidade: "P1" as const,
    titulo: "Fila de webhooks parada",
    descricao: "Nada processa desde 02:00",
    origem: "MANUAL" as const,
    abertoPorEmail: "eduardo.tonel@appmax.com.br",
    abertoPorId: null,
    ...extra,
  };
}
