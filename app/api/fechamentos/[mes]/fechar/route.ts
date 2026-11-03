import { prisma } from "@/lib/db";
import { exigirAdmin } from "@/lib/auth/guards";
import { jsonErro, jsonOk, mesValido } from "@/lib/http";

/**
 * Fechar o mês trava substituições, acionamentos e geração de escala do
 * período. Não congela números — o relatório segue sendo calculado.
 */
export async function POST(_req: Request, ctx: { params: Promise<{ mes: string }> }) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const { mes } = await ctx.params;
  if (!mesValido(mes)) return jsonErro(422, "mes_invalido");

  const existente = await prisma.fechamentoMes.findUnique({ where: { mes } });
  if (existente?.status === "FECHADO") return jsonErro(409, "mes_ja_fechado");

  const fechamento = await prisma.fechamentoMes.upsert({
    where: { mes },
    update: { status: "FECHADO", fechadoEm: new Date(), fechadoPorId: guard.atual.pessoaId },
    create: {
      mes,
      status: "FECHADO",
      fechadoEm: new Date(),
      fechadoPorId: guard.atual.pessoaId,
    },
    include: { fechadoPor: { select: { id: true, nome: true } } },
  });
  return jsonOk(fechamento);
}
