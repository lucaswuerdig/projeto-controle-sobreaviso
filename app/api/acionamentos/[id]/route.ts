// Fase 2: o registro manual da Fase 1 foi aposentado — abertoEm e
// reconhecidoEm são preenchidos automaticamente pelo fluxo de acionamento.
// Restam a leitura do chamado e a exclusão administrativa.

import { exigirAdmin, exigirSessao } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { excluirAcionamento } from "@/lib/services/acionamentos";
import { jsonErro, jsonOk } from "@/lib/http";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirSessao();
  if (!guard.ok) return guard.resposta;

  const { id } = await ctx.params;
  const acionamento = await prisma.acionamento.findUnique({
    where: { id },
    include: {
      pessoa: { select: { id: true, nome: true } },
      reconhecidoPor: { select: { id: true, nome: true } },
      abertoPor: { select: { id: true, nome: true } },
      politica: { select: { id: true, nome: true } },
      turno: {
        select: { id: true, inicio: true, fim: true, jornada: { select: { id: true, nome: true } } },
      },
      eventos: { orderBy: { ocorridoEm: "asc" } },
      tentativas: { orderBy: { enviadoEm: "asc" } },
    },
  });
  if (!acionamento) return jsonErro(404, "acionamento_nao_encontrado");
  return jsonOk(acionamento);
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const { id } = await ctx.params;
  const resultado = await excluirAcionamento(id);
  if (resultado.tipo === "erro") {
    return jsonErro(resultado.status, resultado.erro, resultado.contexto);
  }
  return jsonOk({ ok: true });
}
