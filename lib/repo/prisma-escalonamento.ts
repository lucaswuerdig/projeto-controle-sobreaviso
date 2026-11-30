// Implementação Prisma da porta de persistência do escalonamento.
// O claim do cron usa SELECT ... FOR UPDATE SKIP LOCKED: é o que substitui
// o timer em serverless e impede escalonamento duplicado (T14).

import { prisma } from "@/lib/db";
import { pessoaEfetiva, resolverCobertura } from "@/lib/domain/cobertura";
import { mesEstaFechado } from "@/lib/domain/fechamento";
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
import { TZ_PADRAO } from "@/lib/http";
import { Prisma, type Acionamento, type PoliticaEscalonamento, type NivelEscalonamento, type TentativaNotificacao } from "@prisma/client";
import { DateTime } from "luxon";

function paraReg(a: Acionamento): AcionamentoReg {
  return {
    id: a.id,
    status: a.status as AcionamentoReg["status"],
    origem: a.origem as AcionamentoReg["origem"],
    severidade: a.severidade,
    titulo: a.titulo,
    descricao: a.descricao,
    turnoId: a.turnoId,
    abertoEm: a.abertoEm,
    abertoPorEmail: a.abertoPorEmail,
    abertoPorId: a.abertoPorId,
    reconhecidoEm: a.reconhecidoEm,
    reconhecidoPorId: a.reconhecidoPorId,
    encerradoEm: a.encerradoEm,
    pessoaId: a.pessoaId,
    clienteAfetado: a.clienteAfetado,
    contexto: a.contexto,
    alcance: a.alcance,
    perdaFinanceira: a.perdaFinanceira,
    comoReproduzir: a.comoReproduzir,
    jaTentou: a.jaTentou,
    desdeQuando: a.desdeQuando,
    dedupKey: a.dedupKey,
    politicaId: a.politicaId,
    nivelAtual: a.nivelAtual,
    repeticaoAtual: a.repeticaoAtual,
    tentativaVozAtual: a.tentativaVozAtual,
    proximaEscalacaoEm: a.proximaEscalacaoEm,
    slackChannelId: a.slackChannelId,
    slackMessageTs: a.slackMessageTs,
  };
}

function politicaParaInfo(p: PoliticaEscalonamento & { niveis: NivelEscalonamento[] }): PoliticaInfo {
  return {
    id: p.id,
    nome: p.nome,
    severidades: p.severidades as SeveridadeAc[],
    jornadaId: p.jornadaId,
    repeticoes: p.repeticoes,
    niveis: [...p.niveis]
      .sort((a, b) => a.ordem - b.ordem)
      .map((n) => ({
        ordem: n.ordem,
        alvoTipo: n.alvoTipo,
        alvoPessoaId: n.alvoPessoaId,
        alvoCanal: n.alvoCanal,
        canais: n.canais,
        esperaMinutos: n.esperaMinutos,
        tentativasVoz: n.tentativasVoz,
      })),
  };
}

function tentativaParaReg(t: TentativaNotificacao): TentativaReg {
  return {
    id: t.id,
    acionamentoId: t.acionamentoId,
    nivel: t.nivel,
    pessoaId: t.pessoaId,
    canal: t.canal,
    provider: t.provider,
    providerMessageId: t.providerMessageId,
    status: t.status,
    enviadoEm: t.enviadoEm,
    finalizadoEm: t.finalizadoEm,
    erro: t.erro,
  };
}

export class PrismaEscalonamentoRepo implements EscalonamentoRepo {
  async criar(dados: NovoAcionamentoReg): Promise<AcionamentoReg> {
    const a = await prisma.acionamento.create({ data: { ...dados } });
    return paraReg(a);
  }

  async buscar(id: string): Promise<AcionamentoReg | null> {
    const a = await prisma.acionamento.findUnique({ where: { id } });
    return a ? paraReg(a) : null;
  }

  async buscarPorDedup(dedupKey: string, desde: Date): Promise<AcionamentoReg | null> {
    const a = await prisma.acionamento.findFirst({
      where: { dedupKey, abertoEm: { gte: desde } },
      orderBy: { abertoEm: "desc" },
    });
    return a ? paraReg(a) : null;
  }

  async atualizar(id: string, patch: Partial<AcionamentoReg>): Promise<AcionamentoReg> {
    const { id: _ignorado, ...dados } = patch;
    const a = await prisma.acionamento.update({ where: { id }, data: dados });
    return paraReg(a);
  }

  async ackAtomico(
    id: string,
    pessoaId: string,
    quando: Date
  ): Promise<{ aplicado: boolean; acionamento: AcionamentoReg }> {
    // updateMany com guarda de status: o primeiro ack vence a corrida (B2/T7).
    const r = await prisma.acionamento.updateMany({
      where: { id, status: { in: ["ABERTO", "NAO_ATENDIDO"] } },
      data: {
        status: "RECONHECIDO",
        reconhecidoEm: quando,
        reconhecidoPorId: pessoaId,
        pessoaId,
        proximaEscalacaoEm: null,
      },
    });
    const a = await prisma.acionamento.findUniqueOrThrow({ where: { id } });
    return { aplicado: r.count > 0, acionamento: paraReg(a) };
  }

  async claimVencidos(agora: Date, lease: Date): Promise<AcionamentoReg[]> {
    const ids = await prisma.$transaction(async (tx) => {
      const linhas = await tx.$queryRaw<Array<{ id: string }>>(
        Prisma.sql`SELECT "id" FROM "Acionamento"
          WHERE "status" = 'ABERTO' AND "proximaEscalacaoEm" <= ${agora}
          ORDER BY "proximaEscalacaoEm"
          LIMIT 50
          FOR UPDATE SKIP LOCKED`
      );
      const selecionados = linhas.map((l) => l.id);
      if (selecionados.length) {
        await tx.acionamento.updateMany({
          where: { id: { in: selecionados } },
          data: { proximaEscalacaoEm: lease },
        });
      }
      return selecionados;
    });
    if (!ids.length) return [];
    const regs = await prisma.acionamento.findMany({ where: { id: { in: ids } } });
    return regs.map(paraReg);
  }

  async politica(id: string): Promise<PoliticaInfo | null> {
    const p = await prisma.politicaEscalonamento.findUnique({ where: { id }, include: { niveis: true } });
    return p ? politicaParaInfo(p) : null;
  }

  async politicaPara(severidade: SeveridadeAc, jornadaId: string | null): Promise<PoliticaInfo | null> {
    const candidatas = await prisma.politicaEscalonamento.findMany({
      where: { ativo: true, severidades: { has: severidade } },
      include: { niveis: true },
    });
    const daJornada = jornadaId ? candidatas.find((p) => p.jornadaId === jornadaId) : undefined;
    const geral = candidatas.find((p) => p.jornadaId === null);
    const escolhida = daJornada ?? geral ?? candidatas[0];
    return escolhida ? politicaParaInfo(escolhida) : null;
  }

  async coberturaEm(instante: Date): Promise<CoberturaAtual | null> {
    const turnos = await prisma.turno.findMany({
      where: { inicio: { lte: instante }, fim: { gt: instante } },
      include: { substituicoes: true },
    });
    const resolvido = resolverCobertura(instante, turnos, turnos.flatMap((t) => t.substituicoes));
    if (!resolvido?.turno.id) return null;
    return {
      turnoId: resolvido.turno.id,
      jornadaId: resolvido.turno.jornadaId,
      primarioId: resolvido.primarioId,
      secundarioId: resolvido.secundarioId,
    };
  }

  async efetivosDoTurno(turnoId: string, instante: Date): Promise<{ primarioId: string; secundarioId: string } | null> {
    const turno = await prisma.turno.findUnique({ where: { id: turnoId }, include: { substituicoes: true } });
    if (!turno) return null;
    return {
      primarioId: pessoaEfetiva(turno, turno.substituicoes, "PRIMARIO", instante),
      secundarioId: pessoaEfetiva(turno, turno.substituicoes, "SECUNDARIO", instante),
    };
  }

  async pessoa(id: string): Promise<PessoaRef | null> {
    const p = await prisma.pessoa.findUnique({
      where: { id },
      select: { id: true, nome: true, email: true, telefone: true, podeAcionar: true },
    });
    return p;
  }

  async pessoaPorEmail(email: string): Promise<PessoaRef | null> {
    const p = await prisma.pessoa.findUnique({
      where: { email: email.toLowerCase() },
      select: { id: true, nome: true, email: true, telefone: true, podeAcionar: true },
    });
    return p;
  }

  async mesFechado(instante: Date): Promise<boolean> {
    const mes = DateTime.fromJSDate(instante, { zone: TZ_PADRAO }).toFormat("yyyy-MM");
    const todos = await prisma.fechamentoMes.findMany({ select: { mes: true, status: true } });
    return mesEstaFechado(mes, todos);
  }

  async registrarEvento(acionamentoId: string, evento: EventoReg): Promise<void> {
    await prisma.acionamentoEvento.create({
      data: {
        acionamentoId,
        tipo: evento.tipo,
        pessoaId: evento.pessoaId ?? null,
        nivel: evento.nivel ?? null,
        canal: evento.canal ?? null,
        ocorridoEm: evento.ocorridoEm,
        payload: evento.payload ? (evento.payload as Prisma.InputJsonValue) : Prisma.JsonNull,
      },
    });
  }

  async eventos(acionamentoId: string): Promise<EventoReg[]> {
    const linhas = await prisma.acionamentoEvento.findMany({
      where: { acionamentoId },
      orderBy: { ocorridoEm: "asc" },
    });
    return linhas.map((e) => ({
      tipo: e.tipo,
      pessoaId: e.pessoaId,
      nivel: e.nivel,
      canal: e.canal,
      ocorridoEm: e.ocorridoEm,
      payload: (e.payload as Record<string, unknown> | null) ?? undefined,
    }));
  }

  async registrarTentativa(t: Omit<TentativaReg, "id">): Promise<TentativaReg> {
    const criada = await prisma.tentativaNotificacao.create({ data: { ...t } });
    return tentativaParaReg(criada);
  }

  async atualizarTentativa(id: string, patch: Partial<TentativaReg>): Promise<void> {
    const { id: _ignorado, ...dados } = patch;
    await prisma.tentativaNotificacao.update({ where: { id }, data: dados });
  }

  async tentativaPorChamada(provider: string, chamadaId: string): Promise<TentativaReg | null> {
    const t = await prisma.tentativaNotificacao.findFirst({
      where: { provider, providerMessageId: chamadaId },
      orderBy: { enviadoEm: "desc" },
    });
    return t ? tentativaParaReg(t) : null;
  }

  async idempotente(provider: string, chave: string): Promise<boolean> {
    try {
      await prisma.eventoWebhook.create({ data: { provider, chave } });
      return true;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return false;
      throw e;
    }
  }
}
