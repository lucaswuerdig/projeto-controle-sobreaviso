import { prisma } from "@/lib/db";
import { exigirAdmin, exigirSessao } from "@/lib/auth/guards";
import { jsonErro, jsonOk, lerJson } from "@/lib/http";

interface RegraEntrada {
  diasSemana: number[];
  horaInicio: string;
  horaFim: string;
}

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

function validarRegra(r: RegraEntrada): string | null {
  if (!Array.isArray(r.diasSemana) || r.diasSemana.length === 0) return "dias_semana_obrigatorios";
  if (r.diasSemana.some((d) => d < 0 || d > 6)) return "dia_semana_invalido";
  if (!HORA.test(r.horaInicio) || !HORA.test(r.horaFim)) return "hora_invalida";
  // V6 — horaFim posterior a horaInicio na mesma regra
  if (r.horaFim <= r.horaInicio) return "hora_fim_antes_do_inicio";
  return null;
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirSessao();
  if (!guard.ok) return guard.resposta;

  const { id } = await ctx.params;
  const regras = await prisma.regraCobertura.findMany({ where: { jornadaId: id } });
  return jsonOk(regras);
}

/** Substitui o conjunto de regras da jornada de uma vez. */
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const { id } = await ctx.params;
  const jornada = await prisma.jornada.findUnique({ where: { id } });
  if (!jornada) return jsonErro(404, "jornada_nao_encontrada");

  const body = await lerJson<{ regras?: RegraEntrada[] }>(req);
  if (!body?.regras || !Array.isArray(body.regras)) return jsonErro(422, "regras_obrigatorias");

  for (const regra of body.regras) {
    const erro = validarRegra(regra);
    if (erro) return jsonErro(422, erro);
  }

  const regras = await prisma.$transaction(async (tx) => {
    await tx.regraCobertura.deleteMany({ where: { jornadaId: id } });
    await tx.regraCobertura.createMany({
      data: body.regras!.map((r) => ({
        jornadaId: id,
        diasSemana: r.diasSemana,
        horaInicio: r.horaInicio,
        horaFim: r.horaFim,
      })),
    });
    return tx.regraCobertura.findMany({ where: { jornadaId: id } });
  });
  return jsonOk(regras);
}
