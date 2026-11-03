import { prisma } from "@/lib/db";
import { exigirAdmin } from "@/lib/auth/guards";
import { jsonErro, jsonOk, mesValido } from "@/lib/http";

/** Reabrir é só do ADMIN e grava quem reabriu. */
export async function POST(_req: Request, ctx: { params: Promise<{ mes: string }> }) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const { mes } = await ctx.params;
  if (!mesValido(mes)) return jsonErro(422, "mes_invalido");

  const existente = await prisma.fechamentoMes.findUnique({ where: { mes } });
  if (!existente || existente.status !== "FECHADO") return jsonErro(409, "mes_nao_fechado");

  const fechamento = await prisma.fechamentoMes.update({
    where: { mes },
    data: { status: "ABERTO", reabertoEm: new Date(), reabertoPorId: guard.atual.pessoaId },
    include: {
      fechadoPor: { select: { id: true, nome: true } },
      reabertoPor: { select: { id: true, nome: true } },
    },
  });
  return jsonOk(fechamento);
}
