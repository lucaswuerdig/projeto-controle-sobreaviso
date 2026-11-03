import { prisma } from "@/lib/db";
import { exigirAdmin, exigirSessao } from "@/lib/auth/guards";
import { jsonErro, jsonOk, lerJson } from "@/lib/http";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirSessao();
  if (!guard.ok) return guard.resposta;

  const { id } = await ctx.params;
  const rodizios = await prisma.jornadaRodizio.findMany({ where: { jornadaId: id } });
  return jsonOk(rodizios);
}

/**
 * Define o offset do rodízio da jornada para um time. O offset desloca a
 * posição inicial do rodízio — com 5 duplas, offset 2 impede que a mesma dupla
 * pegue as noites de semana e o fim de semana seguinte.
 */
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const { id } = await ctx.params;
  const jornada = await prisma.jornada.findUnique({ where: { id } });
  if (!jornada) return jsonErro(404, "jornada_nao_encontrada");

  const body = await lerJson<{ timeId?: string; offset?: number }>(req);
  if (!body?.timeId || body.offset === undefined) return jsonErro(422, "campos_obrigatorios");
  if (!Number.isInteger(body.offset) || body.offset < 0) return jsonErro(422, "offset_invalido");

  const time = await prisma.time.findUnique({ where: { id: body.timeId } });
  if (!time) return jsonErro(404, "time_nao_encontrado");

  const rodizio = await prisma.jornadaRodizio.upsert({
    where: { jornadaId_timeId: { jornadaId: id, timeId: body.timeId } },
    update: { offset: body.offset },
    create: { jornadaId: id, timeId: body.timeId, offset: body.offset },
  });
  return jsonOk(rodizio);
}
