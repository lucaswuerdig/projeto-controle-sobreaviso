import { prisma } from "@/lib/db";
import { intervaloTocaMesFechado } from "@/lib/domain/fechamento";
import { horasPessoaMes } from "@/lib/domain/horas";
import { validarSubstituicao, type NovaSubstituicao } from "@/lib/domain/substituicoes";
import type { SubstituicaoLike } from "@/lib/domain/tipos";
import { intervaloDoMes } from "@/lib/domain/util";
import { TZ_PADRAO } from "@/lib/http";
import type { MotivoSubstituicao } from "@prisma/client";
import { DateTime } from "luxon";

export type ResultadoSubstituicao =
  | { tipo: "ok"; substituicao: unknown }
  | { tipo: "erro"; status: number; erro: string; contexto?: Record<string, unknown> };

async function fechamentos() {
  return prisma.fechamentoMes.findMany({ select: { mes: true, status: true } });
}

export async function validar(nova: NovaSubstituicao) {
  const turno = await prisma.turno.findUnique({ where: { id: nova.turnoId } });
  if (!turno) return { erro: { status: 404, erro: "turno_nao_encontrado" }, turno: null };

  const mesFechado = intervaloTocaMesFechado(nova, TZ_PADRAO, await fechamentos());
  if (mesFechado) return { erro: { status: 423, erro: "mes_fechado", contexto: { mes: mesFechado } }, turno };

  const substituicoesDoTurno = await prisma.substituicao.findMany({
    where: { turnoId: nova.turnoId },
  });
  const outrosTurnos = await prisma.turno.findMany({
    where: { id: { not: nova.turnoId }, inicio: { lt: nova.fim }, fim: { gt: nova.inicio } },
  });
  const substituicoesOutros = await prisma.substituicao.findMany({
    where: { turnoId: { in: outrosTurnos.map((t) => t.id) } },
  });

  const invalida = validarSubstituicao(
    nova,
    turno,
    substituicoesDoTurno,
    outrosTurnos,
    substituicoesOutros
  );
  if (invalida) {
    const { status, erro, ...contexto } = invalida;
    return { erro: { status, erro, contexto }, turno };
  }
  return { erro: null, turno };
}

export async function criarSubstituicao(
  nova: NovaSubstituicao & { motivo: MotivoSubstituicao; observacao?: string | null },
  criadoPorId: string
): Promise<ResultadoSubstituicao> {
  const { erro } = await validar(nova);
  if (erro) return { tipo: "erro", status: erro.status, erro: erro.erro, contexto: erro.contexto };

  const substituicao = await prisma.substituicao.create({
    data: {
      turnoId: nova.turnoId,
      papel: nova.papel,
      pessoaSaiuId: nova.pessoaSaiuId,
      pessoaEntrouId: nova.pessoaEntrouId,
      inicio: nova.inicio,
      fim: nova.fim,
      motivo: nova.motivo,
      observacao: nova.observacao ?? null,
      criadoPorId,
    },
    include: {
      pessoaSaiu: { select: { id: true, nome: true } },
      pessoaEntrou: { select: { id: true, nome: true } },
    },
  });
  return { tipo: "ok", substituicao };
}

/** Prévia de impacto em horas nos dois lados, no mês em que a substituição começa. */
export async function impactoSubstituicao(nova: NovaSubstituicao) {
  const mes = DateTime.fromJSDate(nova.inicio, { zone: TZ_PADRAO }).toFormat("yyyy-MM");
  const bounds = intervaloDoMes(mes, TZ_PADRAO);

  const turnos = await prisma.turno.findMany({
    where: { inicio: { lt: bounds.fim }, fim: { gt: bounds.inicio } },
  });
  const substituicoes = await prisma.substituicao.findMany({
    where: { inicio: { lt: bounds.fim }, fim: { gt: bounds.inicio } },
  });

  const depois: SubstituicaoLike[] = [...substituicoes, { ...nova, id: "nova" }];

  const calc = (pessoaId: string, subs: SubstituicaoLike[]) =>
    horasPessoaMes(pessoaId, mes, TZ_PADRAO, turnos, subs, []).horasEspera;

  return {
    mes,
    saiu: {
      pessoaId: nova.pessoaSaiuId,
      horasAntes: calc(nova.pessoaSaiuId, substituicoes),
      horasDepois: calc(nova.pessoaSaiuId, depois),
    },
    entrou: {
      pessoaId: nova.pessoaEntrouId,
      horasAntes: calc(nova.pessoaEntrouId, substituicoes),
      horasDepois: calc(nova.pessoaEntrouId, depois),
    },
  };
}

export async function excluirSubstituicao(id: string): Promise<ResultadoSubstituicao> {
  const sub = await prisma.substituicao.findUnique({ where: { id } });
  if (!sub) return { tipo: "erro", status: 404, erro: "substituicao_nao_encontrada" };

  const mesFechado = intervaloTocaMesFechado(sub, TZ_PADRAO, await fechamentos());
  if (mesFechado) return { tipo: "erro", status: 423, erro: "mes_fechado", contexto: { mes: mesFechado } };

  await prisma.substituicao.delete({ where: { id } });
  return { tipo: "ok", substituicao: sub };
}
