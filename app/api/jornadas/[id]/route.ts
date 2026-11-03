import { prisma } from "@/lib/db";
import { exigirAdmin, exigirSessao } from "@/lib/auth/guards";
import { jsonErro, jsonOk, lerJson } from "@/lib/http";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirSessao();
  if (!guard.ok) return guard.resposta;

  const { id } = await ctx.params;
  const jornada = await prisma.jornada.findUnique({
    where: { id },
    include: { regras: true, rodizios: true },
  });
  if (!jornada) return jsonErro(404, "jornada_nao_encontrada");
  return jsonOk(jornada);
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const { id } = await ctx.params;
  const atual = await prisma.jornada.findUnique({ where: { id } });
  if (!atual) return jsonErro(404, "jornada_nao_encontrada");

  const body = await lerJson<{
    nome?: string;
    timezone?: string;
    handoffDiaSemana?: number;
    handoffHora?: string;
    ativo?: boolean;
  }>(req);
  if (!body) return jsonErro(400, "corpo_invalido");
  if (
    body.handoffDiaSemana !== undefined &&
    (body.handoffDiaSemana < 0 || body.handoffDiaSemana > 6)
  ) {
    return jsonErro(422, "dia_semana_invalido");
  }
  if (body.handoffHora !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.handoffHora)) {
    return jsonErro(422, "hora_invalida");
  }

  const jornada = await prisma.jornada.update({
    where: { id },
    data: body,
    include: { regras: true, rodizios: true },
  });
  return jsonOk(jornada);
}
