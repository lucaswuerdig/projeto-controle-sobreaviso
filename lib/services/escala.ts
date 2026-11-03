import { prisma } from "@/lib/db";
import {
  avisosColisaoEntreJornadas,
  encontrarConflitos,
  gerarTurnosDoMes,
} from "@/lib/domain/geracao";
import { mesEstaFechado } from "@/lib/domain/fechamento";
import { intervaloDoMes } from "@/lib/domain/util";
import type { AvisoColisao, ConflitoTurno, TurnoGerado } from "@/lib/domain/tipos";
import { DateTime } from "luxon";

export type ResultadoGeracao =
  | { tipo: "ok"; cicloId: string; turnos: TurnoGerado[]; avisos: AvisoColisao[] }
  | { tipo: "conflito"; conflitos: ConflitoTurno[] }
  | { tipo: "mes_fechado"; mes: string }
  | { tipo: "sem_jornada" }
  | { tipo: "sem_duplas" };

async function montarContexto(jornadaId: string, mes: string) {
  const jornada = await prisma.jornada.findUnique({
    where: { id: jornadaId },
    include: { regras: true, rodizios: true },
  });
  if (!jornada) return null;

  const rodizio = jornada.rodizios[0] ?? null;
  const timeId = rodizio?.timeId ?? (await prisma.time.findFirst({ where: { ativo: true } }))?.id;
  const duplas = timeId
    ? await prisma.dupla.findMany({
        where: { timeId, ativo: true },
        orderBy: { ordem: "asc" },
      })
    : [];

  const ultimoTurno = await prisma.turno.findFirst({
    where: { jornadaId },
    orderBy: { inicio: "desc" },
    select: { duplaId: true },
  });

  const feriados = await prisma.feriado.findMany();
  const bounds = intervaloDoMes(mes, jornada.timezone);

  return {
    jornada,
    duplas,
    offset: rodizio?.offset ?? 0,
    ultimoTurno,
    feriados: feriados.map((f) => ({
      data: DateTime.fromJSDate(f.data, { zone: "utc" }).toFormat("yyyy-MM-dd"),
      estendeTurnoAnterior: f.estendeTurnoAnterior,
    })),
    bounds,
  };
}

async function calcular(jornadaId: string, mes: string) {
  const ctx = await montarContexto(jornadaId, mes);
  if (!ctx) return { erro: "sem_jornada" as const };
  if (ctx.duplas.length === 0) return { erro: "sem_duplas" as const };

  const turnos = gerarTurnosDoMes({
    jornada: ctx.jornada,
    regras: ctx.jornada.regras,
    duplas: ctx.duplas,
    offset: ctx.offset,
    ultimoTurno: ctx.ultimoTurno,
    mes,
    feriados: ctx.feriados,
  });

  if (turnos.length === 0) return { erro: null, ctx, turnos, existentes: [], outras: [] };

  const inicioMin = new Date(Math.min(...turnos.map((t) => t.inicio.getTime())));
  const fimMax = new Date(Math.max(...turnos.map((t) => t.fim.getTime())));

  const existentes = await prisma.turno.findMany({
    where: { jornadaId, inicio: { lt: fimMax }, fim: { gt: inicioMin } },
  });
  const outras = await prisma.turno.findMany({
    where: {
      jornadaId: { not: jornadaId },
      inicio: { lt: new Date(fimMax.getTime() + 24 * 3_600_000) },
      fim: { gt: new Date(inicioMin.getTime() - 24 * 3_600_000) },
    },
  });

  return { erro: null, ctx, turnos, existentes, outras };
}

async function nomesDeJornadas(): Promise<Record<string, string>> {
  const jornadas = await prisma.jornada.findMany({ select: { id: true, nome: true } });
  return Object.fromEntries(jornadas.map((j) => [j.id, j.nome]));
}

export async function previewEscala(jornadaId: string, mes: string) {
  const r = await calcular(jornadaId, mes);
  if (r.erro) return { tipo: r.erro } as const;

  const nomes = await nomesDeJornadas();
  const avisos = avisosColisaoEntreJornadas(r.turnos, r.outras, nomes);
  const conflitos = encontrarConflitos(r.turnos, r.existentes);
  const duplasPorId = new Map(r.ctx.duplas.map((d) => [d.id, d]));

  return {
    tipo: "ok" as const,
    mes,
    turnos: r.turnos.map((t) => ({
      jornadaId: t.jornadaId,
      duplaId: t.duplaId,
      ordemDupla: duplasPorId.get(t.duplaId)?.ordem,
      primarioId: t.primarioId,
      secundarioId: t.secundarioId,
      inicio: t.inicio.toISOString(),
      fim: t.fim.toISOString(),
    })),
    avisos,
    conflitos,
  };
}

export async function gerarEscala(
  jornadaId: string,
  mes: string
): Promise<ResultadoGeracao> {
  const fechamentos = await prisma.fechamentoMes.findMany({ select: { mes: true, status: true } });
  if (mesEstaFechado(mes, fechamentos)) return { tipo: "mes_fechado", mes };

  const r = await calcular(jornadaId, mes);
  if (r.erro === "sem_jornada") return { tipo: "sem_jornada" };
  if (r.erro === "sem_duplas") return { tipo: "sem_duplas" };

  const conflitos = encontrarConflitos(r.turnos, r.existentes);
  if (conflitos.length > 0) return { tipo: "conflito", conflitos };

  const nomes = await nomesDeJornadas();
  const avisos = avisosColisaoEntreJornadas(r.turnos, r.outras, nomes);
  const cicloId = `${jornadaId}:${mes}`;

  await prisma.turno.createMany({
    data: r.turnos.map((t) => ({
      jornadaId: t.jornadaId,
      duplaId: t.duplaId,
      primarioId: t.primarioId,
      secundarioId: t.secundarioId,
      inicio: t.inicio,
      fim: t.fim,
      cicloId,
    })),
  });

  return { tipo: "ok", cicloId, turnos: r.turnos, avisos };
}

/**
 * Lista turnos no período com as substituições aplicadas nos campos
 * primario/secundario (substituições que cobrem o turno inteiro trocam o
 * campo; as parciais aparecem na lista `substituicoes`).
 */
export async function listarEscala(de: Date, ate: Date, jornadaId?: string) {
  const turnos = await prisma.turno.findMany({
    where: {
      ...(jornadaId ? { jornadaId } : {}),
      inicio: { lt: ate },
      fim: { gt: de },
    },
    orderBy: { inicio: "asc" },
    include: {
      jornada: { select: { id: true, nome: true } },
      primario: { select: { id: true, nome: true } },
      secundario: { select: { id: true, nome: true } },
      substituicoes: {
        orderBy: { inicio: "asc" },
        include: {
          pessoaSaiu: { select: { id: true, nome: true } },
          pessoaEntrou: { select: { id: true, nome: true } },
          criadoPor: { select: { id: true, nome: true } },
        },
      },
    },
  });

  return turnos.map((t) => {
    let primario = t.primario;
    let secundario = t.secundario;
    for (const s of t.substituicoes) {
      const cobreTudo = s.inicio <= t.inicio && s.fim >= t.fim;
      if (!cobreTudo) continue;
      if (s.papel === "PRIMARIO") primario = s.pessoaEntrou;
      else secundario = s.pessoaEntrou;
    }
    return {
      id: t.id,
      jornada: t.jornada,
      inicio: t.inicio.toISOString(),
      fim: t.fim.toISOString(),
      status: t.status,
      cicloId: t.cicloId,
      duplaId: t.duplaId,
      primario,
      secundario,
      titularPrimario: t.primario,
      titularSecundario: t.secundario,
      substituicoes: t.substituicoes.map((s) => ({
        id: s.id,
        papel: s.papel,
        pessoaSaiu: s.pessoaSaiu,
        pessoaEntrou: s.pessoaEntrou,
        inicio: s.inicio.toISOString(),
        fim: s.fim.toISOString(),
        motivo: s.motivo,
        observacao: s.observacao,
        criadoPor: s.criadoPor,
        criadoEm: s.criadoEm.toISOString(),
      })),
    };
  });
}
