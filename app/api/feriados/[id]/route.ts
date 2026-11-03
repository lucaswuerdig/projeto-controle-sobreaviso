import { prisma } from "@/lib/db";
import { exigirAdmin } from "@/lib/auth/guards";
import { jsonErro, jsonOk, lerJson } from "@/lib/http";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const { id } = await ctx.params;
  const atual = await prisma.feriado.findUnique({ where: { id } });
  if (!atual) return jsonErro(404, "feriado_nao_encontrado");

  const body = await lerJson<{ nome?: string; estendeTurnoAnterior?: boolean }>(req);
  if (!body) return jsonErro(400, "corpo_invalido");

  const feriado = await prisma.feriado.update({ where: { id }, data: body });
  return jsonOk(feriado);
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const { id } = await ctx.params;
  const atual = await prisma.feriado.findUnique({ where: { id } });
  if (!atual) return jsonErro(404, "feriado_nao_encontrado");

  await prisma.feriado.delete({ where: { id } });
  return jsonOk({ ok: true });
}
