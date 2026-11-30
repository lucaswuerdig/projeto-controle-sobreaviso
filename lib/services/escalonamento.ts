// EscalonamentoService — decide o que fazer a seguir. Só conhece as portas:
// nunca um fornecedor, nunca um campo cru de webhook. Em teste, entram um
// repositório em memória e providers falsos (T2–T14 rodam sem rede).

import {
  SEVERIDADES_QUE_ACIONAM,
  linhaThread,
  montarMensagemChat,
  montarRoteiro,
} from "@/lib/domain/escalonamento";
import type { ChatProvider } from "@/lib/domain/ports/chat";
import type { EventoChamada, EventoChat } from "@/lib/domain/ports/eventos";
import type { MessagingProvider } from "@/lib/domain/ports/messaging";
import type {
  AcionamentoReg,
  EscalonamentoRepo,
  NivelInfo,
  PoliticaInfo,
  SeveridadeAc,
} from "@/lib/domain/ports/repositorio";
import type { VoiceProvider } from "@/lib/domain/ports/voice";

export interface DepsEscalonamento {
  repo: EscalonamentoRepo;
  voz: () => VoiceProvider;
  chat: () => ChatProvider | null;
  mensagens: () => MessagingProvider | null;
  agora: () => Date;
  baseUrl: string;
  canalSlack: string | null;
  timezone: string;
  /** Canal citado na mensagem de NAO_ATENDIDO, ex.: "#eng-plantao-critico". */
  canalLideranca?: string | null;
}

export interface AberturaDados {
  severidade: SeveridadeAc;
  titulo: string;
  descricao?: string | null;
  origem: "MANUAL" | "API";
  abertoPorEmail: string;
  abertoPorId?: string | null;
  desdeQuando?: Date | null;
  clienteAfetado?: string | null;
  contexto?: string | null;
  alcance?: "UM" | "VARIOS" | "TODOS" | "DESCONHECIDO" | null;
  perdaFinanceira?: "SIM" | "NAO" | "DESCONHECIDO" | null;
  comoReproduzir?: string | null;
  jaTentou?: string | null;
  dedupKey?: string | null;
}

export type ResultadoAbertura =
  | { tipo: "ok"; acionamento: AcionamentoReg; notificando: string[]; dedup: boolean; aciona: boolean }
  | { tipo: "erro"; status: number; erro: string; contexto?: Record<string, unknown> };

export type ResultadoTransicao =
  | { tipo: "ok"; acionamento: AcionamentoReg; jaAssumidoPor?: string | null }
  | { tipo: "erro"; status: number; erro: string };

const JANELA_DEDUP_MIN = 5;
const LEASE_CLAIM_MIN = 2;

export class EscalonamentoService {
  constructor(private deps: DepsEscalonamento) {}

  // ───────────────────────── abertura ─────────────────────────

  async abrir(dados: AberturaDados): Promise<ResultadoAbertura> {
    const { repo } = this.deps;
    const agora = this.deps.agora();

    if (await repo.mesFechado(agora)) {
      return { tipo: "erro", status: 423, erro: "mes_fechado" };
    }

    // T13 — mesmo dedupKey dentro da janela não abre chamado novo.
    if (dados.dedupKey) {
      const desde = new Date(agora.getTime() - JANELA_DEDUP_MIN * 60_000);
      const existente = await repo.buscarPorDedup(dados.dedupKey, desde);
      if (existente) {
        return { tipo: "ok", acionamento: existente, notificando: [], dedup: true, aciona: false };
      }
    }

    const aciona = SEVERIDADES_QUE_ACIONAM.includes(dados.severidade);
    const cobertura = await repo.coberturaEm(agora);

    // B1 — janela descoberta é decisão do negócio: nunca inventar plantonista.
    if (aciona && !cobertura) {
      return { tipo: "erro", status: 409, erro: "sem_cobertura" };
    }

    const politica = aciona
      ? await repo.politicaPara(dados.severidade, cobertura?.jornadaId ?? null)
      : null;
    if (aciona && !politica) {
      return { tipo: "erro", status: 409, erro: "sem_politica_de_escalonamento" };
    }

    let ac = await repo.criar({
      status: "ABERTO",
      origem: dados.origem,
      severidade: dados.severidade,
      titulo: dados.titulo,
      descricao: dados.descricao ?? null,
      turnoId: cobertura?.turnoId ?? null,
      abertoEm: agora,
      abertoPorEmail: dados.abertoPorEmail,
      abertoPorId: dados.abertoPorId ?? null,
      clienteAfetado: dados.clienteAfetado ?? null,
      contexto: dados.contexto ?? null,
      alcance: dados.alcance ?? null,
      perdaFinanceira: dados.perdaFinanceira ?? null,
      comoReproduzir: dados.comoReproduzir ?? null,
      jaTentou: dados.jaTentou ?? null,
      desdeQuando: dados.desdeQuando ?? null,
      dedupKey: dados.dedupKey ?? null,
      politicaId: politica?.id ?? null,
      nivelAtual: 1,
      repeticaoAtual: 1,
      tentativaVozAtual: 0,
      proximaEscalacaoEm: null,
    });

    await repo.registrarEvento(ac.id, {
      tipo: "CRIADO",
      ocorridoEm: agora,
      pessoaId: dados.abertoPorId ?? null,
      payload: { origem: dados.origem, abertoPorEmail: dados.abertoPorEmail, aciona },
    });

    let notificando: string[] = [];
    if (aciona && politica) {
      await this.publicarSlackInicial(ac, politica);
      ac = (await repo.buscar(ac.id)) ?? ac;
      const r = await this.notificarNivel(ac, politica, politica.niveis[0], agora);
      ac = r.acionamento;
      notificando = r.notificados;
      await this.threadSlack(ac, agora, `Chamado aberto por ${dados.abertoPorEmail}`);
    } else {
      // P2/P3: aceita, registra e entra na fila do próximo dia útil.
      await this.publicarSlackInicial(ac, null);
      ac = (await repo.buscar(ac.id)) ?? ac;
    }

    return { tipo: "ok", acionamento: ac, notificando, dedup: false, aciona };
  }

  // ───────────────────────── notificação de um nível ─────────────────────────

  private async resolverAlvo(
    ac: AcionamentoReg,
    nivel: NivelInfo,
    instante: Date
  ): Promise<{ pessoaId: string | null; papel: string }> {
    const { repo } = this.deps;
    if (nivel.alvoTipo === "PESSOA") return { pessoaId: nivel.alvoPessoaId, papel: "direto" };
    if (nivel.alvoTipo === "CANAL_SLACK") return { pessoaId: null, papel: "canal" };

    // PRIMARIO/SECUNDARIO: resolvidos em tempo de execução contra o turno do
    // chamado, JÁ COM AS SUBSTITUIÇÕES APLICADAS (B5). O turno não muda com a
    // virada durante o chamado (B6) — o turnoId foi gravado na abertura.
    if (!ac.turnoId) return { pessoaId: null, papel: nivel.alvoTipo.toLowerCase() };
    const efetivos = await repo.efetivosDoTurno(ac.turnoId, instante);
    if (!efetivos) return { pessoaId: null, papel: nivel.alvoTipo.toLowerCase() };
    return {
      pessoaId: nivel.alvoTipo === "PRIMARIO" ? efetivos.primarioId : efetivos.secundarioId,
      papel: nivel.alvoTipo === "PRIMARIO" ? "primário" : "secundário",
    };
  }

  /**
   * Notifica o nível em todos os canais configurados e agenda a próxima
   * escalação. Falha de voz (provider fora, B9) escala imediatamente;
   * falta de telefone (B7) e falha de Slack (B11) escalam no prazo normal.
   */
  private async notificarNivel(
    ac: AcionamentoReg,
    politica: PoliticaInfo,
    nivel: NivelInfo,
    agora: Date
  ): Promise<{ acionamento: AcionamentoReg; notificados: string[] }> {
    const { repo } = this.deps;
    const alvo = await this.resolverAlvo(ac, nivel, agora);
    const pessoa = alvo.pessoaId ? await repo.pessoa(alvo.pessoaId) : null;
    const notificados: string[] = [];
    let escalarImediato = false;

    for (const canal of nivel.canais) {
      if (canal === "VOZ") {
        if (!pessoa) continue;
        if (!pessoa.telefone) {
          // B7 — sem telefone: pula voz, registra FALHOU, escala no prazo normal.
          await repo.registrarTentativa({
            acionamentoId: ac.id,
            nivel: nivel.ordem,
            pessoaId: pessoa.id,
            canal: "VOZ",
            provider: "nenhum",
            providerMessageId: null,
            status: "FALHOU",
            enviadoEm: agora,
            finalizadoEm: agora,
            erro: "pessoa_sem_telefone",
          });
          await repo.registrarEvento(ac.id, {
            tipo: "FALHA_NOTIFICACAO",
            ocorridoEm: agora,
            pessoaId: pessoa.id,
            nivel: nivel.ordem,
            canal: "VOZ",
            payload: { motivo: "pessoa_sem_telefone" },
          });
          continue;
        }
        const ok = await this.ligar(ac, nivel, pessoa.id, pessoa.telefone, pessoa.nome, 1, agora);
        if (!ok) escalarImediato = true; // B9
        else notificados.push(pessoa.nome);
      } else if (canal === "SLACK") {
        await this.notificarSlack(ac, nivel, pessoa?.id ?? null, agora);
        if (pessoa && !notificados.includes(pessoa.nome)) notificados.push(pessoa.nome);
      } else if (canal === "SMS" || canal === "WHATSAPP") {
        await this.enviarMensagem(ac, nivel, pessoa, canal, agora);
      } else {
        // PUSH ainda não tem canal de entrega — registra a lacuna.
        await repo.registrarTentativa({
          acionamentoId: ac.id,
          nivel: nivel.ordem,
          pessoaId: pessoa?.id ?? null,
          canal,
          provider: "nenhum",
          providerMessageId: null,
          status: "FALHOU",
          enviadoEm: agora,
          finalizadoEm: agora,
          erro: "canal_nao_suportado",
        });
      }
    }

    await repo.registrarEvento(ac.id, {
      tipo: "NOTIFICADO",
      ocorridoEm: agora,
      pessoaId: pessoa?.id ?? null,
      nivel: nivel.ordem,
      canal: nivel.canais.join(","),
    });

    const proxima = escalarImediato ? agora : new Date(agora.getTime() + nivel.esperaMinutos * 60_000);
    const atualizado = await repo.atualizar(ac.id, {
      proximaEscalacaoEm: proxima,
      tentativaVozAtual: nivel.canais.includes("VOZ") && pessoa?.telefone ? 1 : 0,
    });
    return { acionamento: atualizado, notificados };
  }

  /** Dispara uma ligação. Devolve false quando o provider recusou/caiu (B9). */
  private async ligar(
    ac: AcionamentoReg,
    nivel: NivelInfo,
    pessoaId: string,
    telefone: string,
    pessoaNome: string,
    tentativa: number,
    agora: Date
  ): Promise<boolean> {
    const { repo } = this.deps;
    const voz = this.deps.voz();
    const roteiro = montarRoteiro({
      severidade: ac.severidade,
      titulo: ac.titulo,
      abertoPorNome: ac.abertoPorEmail ?? "monitoramento",
      baseUrl: this.deps.baseUrl,
      provider: voz.nome,
    });

    await this.threadSlack(ac, agora, `Nível ${nivel.ordem} — ligando para ${pessoaNome} (tentativa ${tentativa})`);

    let resultado: { chamadaId: string; status: "INICIADA" | "REJEITADA"; erro?: string };
    try {
      resultado = await voz.ligar(telefone, roteiro);
    } catch (e) {
      resultado = { chamadaId: "", status: "REJEITADA", erro: e instanceof Error ? e.message : String(e) };
    }

    if (resultado.status === "REJEITADA") {
      await repo.registrarTentativa({
        acionamentoId: ac.id,
        nivel: nivel.ordem,
        pessoaId,
        canal: "VOZ",
        provider: voz.nome,
        providerMessageId: resultado.chamadaId || null,
        status: "FALHOU",
        enviadoEm: agora,
        finalizadoEm: agora,
        erro: resultado.erro ?? "rejeitada",
      });
      await repo.registrarEvento(ac.id, {
        tipo: "FALHA_NOTIFICACAO",
        ocorridoEm: agora,
        pessoaId,
        nivel: nivel.ordem,
        canal: "VOZ",
        payload: { motivo: resultado.erro ?? "rejeitada" },
      });
      return false;
    }

    await repo.registrarTentativa({
      acionamentoId: ac.id,
      nivel: nivel.ordem,
      pessoaId,
      canal: "VOZ",
      provider: voz.nome,
      providerMessageId: resultado.chamadaId,
      status: "ENVIANDO",
      enviadoEm: agora,
      finalizadoEm: null,
      erro: null,
    });
    return true;
  }

  private async enviarMensagem(
    ac: AcionamentoReg,
    nivel: NivelInfo,
    pessoa: { id: string; nome: string; telefone: string | null } | null,
    canal: "SMS" | "WHATSAPP",
    agora: Date
  ): Promise<void> {
    const { repo } = this.deps;
    const provider = this.deps.mensagens();
    const texto = `[Appmax ${ac.severidade}] ${ac.titulo} — ${this.deps.baseUrl}/acionamentos/${ac.id}`;
    if (!provider || !pessoa?.telefone) {
      await repo.registrarTentativa({
        acionamentoId: ac.id,
        nivel: nivel.ordem,
        pessoaId: pessoa?.id ?? null,
        canal,
        provider: provider?.nome ?? "nenhum",
        providerMessageId: null,
        status: "FALHOU",
        enviadoEm: agora,
        finalizadoEm: agora,
        erro: provider ? "pessoa_sem_telefone" : "provider_nao_configurado",
      });
      return;
    }
    try {
      const r =
        canal === "SMS"
          ? await provider.enviarSms(pessoa.telefone, { texto })
          : await provider.enviarWhatsapp(pessoa.telefone, { texto });
      await repo.registrarTentativa({
        acionamentoId: ac.id,
        nivel: nivel.ordem,
        pessoaId: pessoa.id,
        canal,
        provider: provider.nome,
        providerMessageId: r.mensagemId || null,
        status: r.status === "ENVIADA" ? "ENVIANDO" : "FALHOU",
        enviadoEm: agora,
        finalizadoEm: r.status === "ENVIADA" ? null : agora,
        erro: r.erro ?? null,
      });
    } catch (e) {
      await repo.registrarTentativa({
        acionamentoId: ac.id,
        nivel: nivel.ordem,
        pessoaId: pessoa.id,
        canal,
        provider: provider.nome,
        providerMessageId: null,
        status: "FALHOU",
        enviadoEm: agora,
        finalizadoEm: agora,
        erro: e instanceof Error ? e.message : String(e),
      });
    }
  }

  // ───────────────────────── Slack (nunca caminho crítico) ─────────────────────────

  private async publicarSlackInicial(ac: AcionamentoReg, politica: PoliticaInfo | null): Promise<void> {
    const { repo } = this.deps;
    const chat = this.deps.chat();
    const canal = this.deps.canalSlack;
    if (!chat || !canal) return;
    try {
      const agora = this.deps.agora();
      const nivel1 = politica?.niveis[0];
      let acionandoNome: string | undefined;
      let acionandoPapel: string | undefined;
      if (nivel1) {
        const alvo = await this.resolverAlvo(ac, nivel1, agora);
        const pessoa = alvo.pessoaId ? await repo.pessoa(alvo.pessoaId) : null;
        acionandoNome = pessoa?.nome;
        acionandoPapel = alvo.papel;
      }
      const msg = montarMensagemChat(ac, {
        timezone: this.deps.timezone,
        baseUrl: this.deps.baseUrl,
        acionandoNome,
        acionandoPapel,
        slaMinutos: nivel1?.esperaMinutos,
      });
      const ref = await chat.publicar(canal, msg, ac.id);
      await repo.atualizar(ac.id, { slackChannelId: ref.canalId, slackMessageTs: ref.ts });
    } catch (e) {
      // B11/T11 — Slack fora do ar não impede o telefone de tocar.
      await repo.registrarTentativa({
        acionamentoId: ac.id,
        nivel: ac.nivelAtual,
        pessoaId: null,
        canal: "SLACK",
        provider: chat.nome,
        providerMessageId: null,
        status: "FALHOU",
        enviadoEm: this.deps.agora(),
        finalizadoEm: this.deps.agora(),
        erro: e instanceof Error ? e.message : String(e),
      });
    }
  }

  private async notificarSlack(
    ac: AcionamentoReg,
    nivel: NivelInfo,
    pessoaId: string | null,
    agora: Date
  ): Promise<void> {
    const { repo } = this.deps;
    const chat = this.deps.chat();
    if (!chat) return;
    try {
      if (nivel.alvoTipo === "CANAL_SLACK" && nivel.alvoCanal) {
        const msg = montarMensagemChat(ac, {
          timezone: this.deps.timezone,
          baseUrl: this.deps.baseUrl,
          canalLideranca: nivel.alvoCanal,
        });
        await chat.publicar(nivel.alvoCanal, msg, ac.id);
      } else {
        await this.sincronizarSlack(ac.id);
      }
      await repo.registrarTentativa({
        acionamentoId: ac.id,
        nivel: nivel.ordem,
        pessoaId,
        canal: "SLACK",
        provider: chat.nome,
        providerMessageId: null,
        status: "ENTREGUE",
        enviadoEm: agora,
        finalizadoEm: agora,
        erro: null,
      });
    } catch (e) {
      await repo.registrarTentativa({
        acionamentoId: ac.id,
        nivel: nivel.ordem,
        pessoaId,
        canal: "SLACK",
        provider: chat.nome,
        providerMessageId: null,
        status: "FALHOU",
        enviadoEm: agora,
        finalizadoEm: agora,
        erro: e instanceof Error ? e.message : String(e),
      });
    }
  }

  /** Reconstrói a mensagem única do canal a partir do estado atual. */
  private async sincronizarSlack(acionamentoId: string): Promise<void> {
    const { repo } = this.deps;
    const chat = this.deps.chat();
    if (!chat) return;
    try {
      const ac = await repo.buscar(acionamentoId);
      if (!ac || !ac.slackChannelId || !ac.slackMessageTs) return;
      const agora = this.deps.agora();
      let acionandoNome: string | undefined;
      let acionandoPapel: string | undefined;
      let slaMinutos: number | undefined;
      if (ac.status === "ABERTO" && ac.politicaId) {
        const politica = await repo.politica(ac.politicaId);
        const nivel = politica?.niveis.find((n) => n.ordem === ac.nivelAtual);
        if (politica && nivel) {
          const alvo = await this.resolverAlvo(ac, nivel, agora);
          const pessoa = alvo.pessoaId ? await repo.pessoa(alvo.pessoaId) : null;
          acionandoNome = pessoa?.nome;
          acionandoPapel = alvo.papel;
          slaMinutos = nivel.esperaMinutos;
        }
      }
      const reconhecidoPor = ac.reconhecidoPorId ? await repo.pessoa(ac.reconhecidoPorId) : null;
      const msg = montarMensagemChat(ac, {
        timezone: this.deps.timezone,
        baseUrl: this.deps.baseUrl,
        acionandoNome,
        acionandoPapel,
        slaMinutos,
        reconhecidoPorNome: reconhecidoPor?.nome,
        canalLideranca: this.deps.canalLideranca ?? undefined,
      });
      await chat.atualizar({ canalId: ac.slackChannelId, ts: ac.slackMessageTs }, msg, ac.id);
    } catch {
      // nunca caminho crítico
    }
  }

  private async threadSlack(ac: AcionamentoReg, quando: Date, texto: string): Promise<void> {
    const chat = this.deps.chat();
    if (!chat) return;
    try {
      const atual = await this.deps.repo.buscar(ac.id);
      if (!atual?.slackChannelId || !atual.slackMessageTs) return;
      await chat.responderThread(
        { canalId: atual.slackChannelId, ts: atual.slackMessageTs },
        linhaThread(quando, this.deps.timezone, texto)
      );
    } catch {
      // nunca caminho crítico
    }
  }

  // ───────────────────────── eventos de voz ─────────────────────────

  async processarEventoVoz(provider: string, evento: EventoChamada): Promise<void> {
    const { repo } = this.deps;
    const agora = this.deps.agora();

    // B10 — webhooks são reenviados: deduplicar por chamada + tipo (+ tecla).
    const chave =
      evento.tipo === "DTMF"
        ? `${evento.chamadaId}:DTMF:${evento.tecla}`
        : `${evento.chamadaId}:${evento.tipo}`;
    if (!(await repo.idempotente(provider, chave))) return;

    const tentativa = await repo.tentativaPorChamada(provider, evento.chamadaId);
    if (!tentativa) return;
    const ac = await repo.buscar(tentativa.acionamentoId);
    if (!ac) return;

    switch (evento.tipo) {
      case "ATENDIDA":
        await repo.atualizarTentativa(tentativa.id, { status: "ATENDIDA" });
        await this.threadSlack(ac, agora, "Atendida");
        return;

      case "DTMF": {
        if (evento.tecla === "1") {
          if (tentativa.pessoaId) {
            await this.ack(ac.id, tentativa.pessoaId, "VOZ");
            await this.threadSlack(ac, agora, "Tecla 1 · assumido");
          }
        } else if (evento.tecla === "2") {
          await this.threadSlack(ac, agora, "Tecla 2 · escalar agora");
          await this.escalarAgora(ac.id, tentativa.pessoaId, "VOZ");
        }
        // Qualquer outra tecla: o roteiro repete no próprio provedor.
        return;
      }

      case "ENCERRADA":
        await repo.atualizarTentativa(tentativa.id, { finalizadoEm: agora });
        return;

      case "NAO_ATENDIDA":
      case "OCUPADO":
      case "CAIXA_POSTAL":
      case "FALHOU": {
        // T6 — caixa postal é NÃO ATENDIDA, nunca ack.
        const status =
          evento.tipo === "NAO_ATENDIDA"
            ? "NAO_ATENDIDA"
            : evento.tipo === "OCUPADO"
              ? "OCUPADO"
              : evento.tipo === "CAIXA_POSTAL"
                ? "CAIXA_POSTAL"
                : "FALHOU";
        await repo.atualizarTentativa(tentativa.id, {
          status,
          finalizadoEm: agora,
          erro: evento.tipo === "FALHOU" ? evento.erro : null,
        });
        await this.threadSlack(
          ac,
          agora,
          status === "NAO_ATENDIDA"
            ? "Não atendida"
            : status === "OCUPADO"
              ? "Ocupado"
              : status === "CAIXA_POSTAL"
                ? "Caixa postal — tratada como não atendida"
                : `Falha na ligação: ${evento.tipo === "FALHOU" ? evento.erro : ""}`
        );

        if (ac.status !== "ABERTO" || tentativa.nivel !== ac.nivelAtual) return;

        const politica = ac.politicaId ? await repo.politica(ac.politicaId) : null;
        const nivel = politica?.niveis.find((n) => n.ordem === ac.nivelAtual);
        if (!politica || !nivel) return;

        if (ac.tentativaVozAtual < nivel.tentativasVoz && tentativa.pessoaId) {
          // Liga de novo antes de escalar: muita gente atende a segunda.
          const pessoa = await repo.pessoa(tentativa.pessoaId);
          if (pessoa?.telefone) {
            const n = ac.tentativaVozAtual + 1;
            await repo.atualizar(ac.id, { tentativaVozAtual: n });
            const ok = await this.ligar(ac, nivel, pessoa.id, pessoa.telefone, pessoa.nome, n, agora);
            if (!ok) await this.escalar(ac.id, agora);
            return;
          }
        }
        // T5 — status ruim esgotou as tentativas do nível: escala JÁ,
        // sem esperar esperaMinutos.
        await this.escalar(ac.id, agora);
        return;
      }
    }
  }

  // ───────────────────────── eventos de chat ─────────────────────────

  async processarEventoChat(evento: EventoChat): Promise<ResultadoTransicao> {
    const { repo } = this.deps;
    const chat = this.deps.chat();
    if (!chat) return { tipo: "erro", status: 503, erro: "chat_nao_configurado" };

    if (!(await repo.idempotente(chat.nome, evento.chaveIdempotencia))) {
      const ac = await repo.buscar(evento.acionamentoId);
      return ac ? { tipo: "ok", acionamento: ac } : { tipo: "erro", status: 404, erro: "acionamento_nao_encontrado" };
    }

    const email = await chat.emailDoUsuario(evento.usuarioChatId);
    const pessoa = email ? await repo.pessoaPorEmail(email) : null;
    if (!pessoa) return { tipo: "erro", status: 403, erro: "usuario_sem_pessoa" };

    // Mesmo serviço de domínio da voz — o canal muda, a regra não (T4).
    if (evento.acao === "ASSUMIR") return this.ack(evento.acionamentoId, pessoa.id, "SLACK");
    if (evento.acao === "ESCALAR") return this.escalarAgora(evento.acionamentoId, pessoa.id, "SLACK");
    return this.encerrar(evento.acionamentoId, pessoa.id, false);
  }

  // ───────────────────────── transições ─────────────────────────

  /**
   * Ack — aceito em ABERTO e NAO_ATENDIDO (B3/B4). Em RECONHECIDO não troca
   * o responsável: devolve quem já assumiu (B2/T7).
   */
  async ack(acionamentoId: string, pessoaId: string, canal: string): Promise<ResultadoTransicao> {
    const { repo } = this.deps;
    const agora = this.deps.agora();
    const existente = await repo.buscar(acionamentoId);
    if (!existente) return { tipo: "erro", status: 404, erro: "acionamento_nao_encontrado" };
    if (existente.status === "ENCERRADO") return { tipo: "erro", status: 422, erro: "acionamento_encerrado" };

    const r = await repo.ackAtomico(acionamentoId, pessoaId, agora);
    if (!r.aplicado) {
      await repo.registrarEvento(acionamentoId, {
        tipo: "ACK",
        ocorridoEm: agora,
        pessoaId,
        canal,
        payload: { ignorado: true, jaAssumidoPor: r.acionamento.reconhecidoPorId },
      });
      return { tipo: "ok", acionamento: r.acionamento, jaAssumidoPor: r.acionamento.reconhecidoPorId };
    }

    await repo.registrarEvento(acionamentoId, { tipo: "ACK", ocorridoEm: agora, pessoaId, canal });
    const pessoa = await repo.pessoa(pessoaId);
    await this.threadSlack(r.acionamento, agora, `Assumido por ${pessoa?.nome ?? pessoaId} via ${canal.toLowerCase()}`);
    await this.sincronizarSlack(acionamentoId);
    return { tipo: "ok", acionamento: r.acionamento };
  }

  /** Escala já, pulando a espera (tecla 2 ou botão do Slack). */
  async escalarAgora(acionamentoId: string, pessoaId: string | null, canal: string): Promise<ResultadoTransicao> {
    const { repo } = this.deps;
    const agora = this.deps.agora();
    const ac = await repo.buscar(acionamentoId);
    if (!ac) return { tipo: "erro", status: 404, erro: "acionamento_nao_encontrado" };
    if (ac.status !== "ABERTO") return { tipo: "erro", status: 422, erro: "estado_invalido" };
    await repo.registrarEvento(acionamentoId, {
      tipo: "ESCALADO",
      ocorridoEm: agora,
      pessoaId,
      canal,
      payload: { manual: true },
    });
    const atualizado = await this.escalar(acionamentoId, agora, true);
    return { tipo: "ok", acionamento: atualizado ?? ac };
  }

  /**
   * Avança um nível; esgotados níveis e repetições, vira NAO_ATENDIDO —
   * estado próprio, nunca ENCERRADO (T10). É a métrica que motivou o projeto.
   */
  private async escalar(acionamentoId: string, agora: Date, jaRegistrouEvento = false): Promise<AcionamentoReg | null> {
    const { repo } = this.deps;
    const ac = await repo.buscar(acionamentoId);
    if (!ac || ac.status !== "ABERTO") return ac;
    const politica = ac.politicaId ? await repo.politica(ac.politicaId) : null;
    if (!politica || politica.niveis.length === 0) {
      return repo.atualizar(ac.id, { proximaEscalacaoEm: null });
    }

    const max = Math.max(...politica.niveis.map((n) => n.ordem));
    let proximoNivel = ac.nivelAtual + 1;
    let repeticao = ac.repeticaoAtual;

    if (proximoNivel > max) {
      if (repeticao < politica.repeticoes) {
        repeticao += 1;
        proximoNivel = politica.niveis[0].ordem;
      } else {
        const esgotado = await repo.atualizar(ac.id, { status: "NAO_ATENDIDO", proximaEscalacaoEm: null });
        await repo.registrarEvento(ac.id, {
          tipo: "ESGOTADO",
          ocorridoEm: agora,
          payload: { niveis: max, repeticoes: politica.repeticoes },
        });
        await this.threadSlack(esgotado, agora, "Esgotados todos os níveis sem resposta — NÃO ATENDIDO");
        await this.sincronizarSlack(ac.id);
        return esgotado;
      }
    }

    const nivel = politica.niveis.find((n) => n.ordem === proximoNivel)!;
    let atualizado = await repo.atualizar(ac.id, {
      nivelAtual: proximoNivel,
      repeticaoAtual: repeticao,
      tentativaVozAtual: 0,
    });
    if (!jaRegistrouEvento) {
      await repo.registrarEvento(ac.id, {
        tipo: "ESCALADO",
        ocorridoEm: agora,
        nivel: proximoNivel,
        payload: { repeticao },
      });
    }
    const r = await this.notificarNivel(atualizado, politica, nivel, agora);
    atualizado = r.acionamento;
    await this.sincronizarSlack(ac.id);
    return atualizado;
  }

  /** Encerrar exige RECONHECIDO; ADMIN pode encerrar direto de ABERTO. */
  async encerrar(acionamentoId: string, pessoaId: string, admin: boolean): Promise<ResultadoTransicao> {
    const { repo } = this.deps;
    const agora = this.deps.agora();
    const ac = await repo.buscar(acionamentoId);
    if (!ac) return { tipo: "erro", status: 404, erro: "acionamento_nao_encontrado" };
    if (ac.status === "ENCERRADO") return { tipo: "erro", status: 422, erro: "acionamento_encerrado" };
    if (ac.status !== "RECONHECIDO" && !(ac.status === "ABERTO" && admin)) {
      return { tipo: "erro", status: 422, erro: "estado_invalido" };
    }

    const atualizado = await repo.atualizar(ac.id, {
      status: "ENCERRADO",
      encerradoEm: agora,
      proximaEscalacaoEm: null,
    });
    await repo.registrarEvento(ac.id, {
      tipo: "ENCERRADO",
      ocorridoEm: agora,
      pessoaId,
      payload: ac.status === "ABERTO" ? { administrativo: true } : undefined,
    });
    const pessoa = await repo.pessoa(pessoaId);
    const duracaoMin = Math.round((agora.getTime() - ac.abertoEm.getTime()) / 60_000);
    await this.threadSlack(atualizado, agora, `Encerrado por ${pessoa?.nome ?? pessoaId} · ${duracaoMin} min`);
    await this.sincronizarSlack(acionamentoId);
    return { tipo: "ok", acionamento: atualizado };
  }

  /** Reabrir (ADMIN): RECONHECIDO → ABERTO, renotificando o nível atual. */
  async reabrir(acionamentoId: string, pessoaId: string): Promise<ResultadoTransicao> {
    const { repo } = this.deps;
    const agora = this.deps.agora();
    const ac = await repo.buscar(acionamentoId);
    if (!ac) return { tipo: "erro", status: 404, erro: "acionamento_nao_encontrado" };
    if (ac.status !== "RECONHECIDO") return { tipo: "erro", status: 422, erro: "estado_invalido" };

    let atualizado = await repo.atualizar(ac.id, {
      status: "ABERTO",
      reconhecidoEm: null,
      reconhecidoPorId: null,
      pessoaId: null,
      tentativaVozAtual: 0,
    });
    await repo.registrarEvento(ac.id, { tipo: "REABERTO", ocorridoEm: agora, pessoaId });
    const politica = ac.politicaId ? await repo.politica(ac.politicaId) : null;
    const nivel = politica?.niveis.find((n) => n.ordem === atualizado.nivelAtual);
    if (politica && nivel) {
      const r = await this.notificarNivel(atualizado, politica, nivel, agora);
      atualizado = r.acionamento;
    }
    await this.sincronizarSlack(acionamentoId);
    return { tipo: "ok", acionamento: atualizado };
  }

  // ───────────────────────── cron ─────────────────────────

  /**
   * Varre acionamentos com proximaEscalacaoEm vencida e escala cada um.
   * O claim é atômico (SKIP LOCKED no Postgres): duas execuções simultâneas
   * nunca escalam o mesmo chamado duas vezes (T14).
   */
  async tick(): Promise<{ processados: number }> {
    const { repo } = this.deps;
    const agora = this.deps.agora();
    const lease = new Date(agora.getTime() + LEASE_CLAIM_MIN * 60_000);
    const vencidos = await repo.claimVencidos(agora, lease);
    for (const ac of vencidos) {
      await this.escalar(ac.id, agora);
    }
    return { processados: vencidos.length };
  }
}
