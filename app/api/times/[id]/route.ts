import { prisma } from "@/lib/db";
import { exigirAdmin } from "@/lib/auth/guards";
import { jsonErro, jsonOk, lerJson } from "@/lib/http";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const { id } = await ctx.params;
  const atual = await prisma.time.findUnique({ where: { id } });
  if (!atual) return jsonErro(404, "time_nao_encontrado");

  const body = await lerJson<{ nome?: string; ativo?: boolean }>(req);
  if (!body) return jsonErro(400, "corpo_invalido");

  const time = await prisma.time.update({ where: { id }, data: body });
  return jsonOk(time);
}
