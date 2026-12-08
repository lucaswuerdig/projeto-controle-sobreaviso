import { prisma } from "@/lib/db";
import { pessoaEfetiva } from "@/lib/domain/cobertura";
import { mesEstaFechado } from "@/lib/domain/fechamento";
import { intervaloDoMes } from "@/lib/domain/util";
import { TZ_PADRAO } from "@/lib/http";
import type { Severidade } from "@prisma/client";
import { DateTime } from "luxon";

export interface NovoAcionamento {
  turnoId: string;
  pessoaId: string;
  severidade: Severidade;
  titulo: string;
  descricao?: string | null;
  abertoEm: Date;
  encerradoEm: Date;
}

export type ResultadoAcionamento =
  | { tipo: "ok"; acionamento: unknown }
  | { tipo: "erro"; status: number; erro: string; contexto?: Record<string, unknown> };

async function fechamentos() {
  return prisma.fechamentoMes.findMany({ select: { mes: true, status: true } });
}

function mesDe(instante: Date): string {
  return DateTime.fromJSDate(instante, { zone: TZ_PADRAO }).toFormat("yyyy-MM");
}

async function validar(dados: NovoAcionamento): Promise<ResultadoAcionamento | null> {
  const turno = await prisma.turno.findUnique({
    where: { id: dados.turnoId },
    include: { substituicoes: true },
  });
  if (!turno) return { tipo: "erro", status: 404, erro: "turno_nao_encontrado" };

  if (dados.encerradoEm <= dados.abertoEm) {
    return { tipo: "erro", status: 422, erro: "intervalo_invalido" };
  }
  if (dados.abertoEm < turno.inicio || dados.abertoEm >= turno.fim) {
    return { tipo: "erro", status: 422, erro: "fora_do_intervalo_do_turno" };
  }

  // Acionamento com abertoEm dentro de um mês FECHADO é recusado (6.9).
  const todos = await fechamentos();
  if (mesEstaFechado(mesDe(dados.abertoEm), todos)) {
    return { tipo: "erro", status: 423, erro: "mes_fechado", contexto: { mes: mesDe(dados.abertoEm) } };
  }

  // pessoaId precisa ser o primário ou o secundário efetivo no instante de
  // abertoEm, já com as substituições aplicadas.
  const efetivos = [
    pessoaEfetiva(turno, turno.substituicoes, "PRIMARIO", dados.abertoEm),
    pessoaEfetiva(turno, turno.substituicoes, "SECUNDARIO", dados.abertoEm),
  ];
  if (!efetivos.includes(dados.pessoaId)) {
    return { tipo: "erro", status: 422, erro: "pessoa_fora_do_turno", contexto: { efetivos } };
  }
  return null;
}

export async function criarAcionamento(dados: NovoAcionamento): Promise<ResultadoAcionamento> {
  const invalido = await validar(dados);
  if (invalido) return invalido;

  const acionamento = await prisma.acionamento.create({
    data: {
      turnoId: dados.turnoId,
      pessoaId: dados.pessoaId,
      origem: "MANUAL",
      severidade: dados.severidade,
      titulo: dados.titulo,
      descricao: dados.descricao ?? null,
      abertoEm: dados.abertoEm,
      encerradoEm: dados.encerradoEm,
      status: "ENCERRADO",
    },
    include: { pessoa: { select: { id: true, nome: true } } },
  });
  return { tipo: "ok", acionamento };
}

export async function atualizarAcionamento(
  id: string,
  patch: Partial<NovoAcionamento>
): Promise<ResultadoAcionamento> {
  const atual = await prisma.acionamento.findUnique({ where: { id } });
  if (!atual) return { tipo: "erro", status: 404, erro: "acionamento_nao_encontrado" };

  const todos = await fechamentos();
  if (mesEstaFechado(mesDe(atual.abertoEm), todos)) {
    return { tipo: "erro", status: 423, erro: "mes_fechado", contexto: { mes: mesDe(atual.abertoEm) } };
  }

  // Acionamento da Fase 2 pode nascer sem turno (ex.: sem cobertura);
  // o editor manual da Fase 1 só trabalha com acionamentos atrelados a turno.
  const turnoId = patch.turnoId ?? atual.turnoId;
  if (!turnoId) return { tipo: "erro", status: 422, erro: "acionamento_sem_turno" };

  const dados: NovoAcionamento = {
    turnoId,
    pessoaId: patch.pessoaId ?? atual.pessoaId ?? "",
    severidade: patch.severidade ?? atual.severidade,
    titulo: patch.titulo ?? atual.titulo,
    descricao: patch.descricao !== undefined ? patch.descricao : atual.descricao,
    abertoEm: patch.abertoEm ?? atual.abertoEm,
    encerradoEm: patch.encerradoEm ?? atual.encerradoEm ?? atual.abertoEm,
  };
  const invalido = await validar(dados);
  if (invalido) return invalido;

  const acionamento = await prisma.acionamento.update({
    where: { id },
    data: {
      turnoId: dados.turnoId,
      pessoaId: dados.pessoaId,
      severidade: dados.severidade,
      titulo: dados.titulo,
      descricao: dados.descricao ?? null,
      abertoEm: dados.abertoEm,
      encerradoEm: dados.encerradoEm,
    },
    include: { pessoa: { select: { id: true, nome: true } } },
  });
  return { tipo: "ok", acionamento };
}

export async function excluirAcionamento(id: string): Promise<ResultadoAcionamento> {
  const atual = await prisma.acionamento.findUnique({ where: { id } });
  if (!atual) return { tipo: "erro", status: 404, erro: "acionamento_nao_encontrado" };

  const todos = await fechamentos();
  if (mesEstaFechado(mesDe(atual.abertoEm), todos)) {
    return { tipo: "erro", status: 423, erro: "mes_fechado", contexto: { mes: mesDe(atual.abertoEm) } };
  }

  await prisma.acionamento.delete({ where: { id } });
  return { tipo: "ok", acionamento: atual };
}

export async function listarAcionamentos(mes: string) {
  const bounds = intervaloDoMes(mes, TZ_PADRAO);
  return prisma.acionamento.findMany({
    where: { abertoEm: { gte: bounds.inicio, lt: bounds.fim } },
    orderBy: { abertoEm: "desc" },
    include: {
      pessoa: { select: { id: true, nome: true } },
      turno: {
        select: {
          id: true,
          inicio: true,
          fim: true,
          jornada: { select: { id: true, nome: true } },
        },
      },
    },
  });
}
