import { prisma } from "@/lib/db";
import { exigirAdmin } from "@/lib/auth/guards";
import { jsonErro, jsonOk, mesValido } from "@/lib/http";

/** Um mês sem registro é considerado ABERTO. */
export async function GET(_req: Request, ctx: { params: Promise<{ mes: string }> }) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const { mes } = await ctx.params;
  if (!mesValido(mes)) return jsonErro(422, "mes_invalido");

  const fechamento = await prisma.fechamentoMes.findUnique({
    where: { mes },
    include: {
      fechadoPor: { select: { id: true, nome: true } },
      reabertoPor: { select: { id: true, nome: true } },
    },
  });
  if (!fechamento) {
    return jsonOk({ mes, status: "ABERTO", fechadoEm: null, fechadoPor: null });
  }
  return jsonOk({
    mes: fechamento.mes,
    status: fechamento.status,
    fechadoEm: fechamento.fechadoEm,
    fechadoPor: fechamento.fechadoPor,
    reabertoEm: fechamento.reabertoEm,
    reabertoPor: fechamento.reabertoPor,
  });
}
