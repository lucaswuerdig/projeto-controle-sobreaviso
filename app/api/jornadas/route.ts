import { prisma } from "@/lib/db";
import { exigirAdmin, exigirSessao } from "@/lib/auth/guards";
import { jsonErro, jsonOk, lerJson } from "@/lib/http";

export async function GET() {
  const guard = await exigirSessao();
  if (!guard.ok) return guard.resposta;

  const jornadas = await prisma.jornada.findMany({
    orderBy: { nome: "asc" },
    include: { regras: true, rodizios: true },
  });
  return jsonOk(jornadas);
}

export async function POST(req: Request) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const body = await lerJson<{
    nome?: string;
    timezone?: string;
    handoffDiaSemana?: number;
    handoffHora?: string;
    ativo?: boolean;
  }>(req);
  if (!body?.nome || body.handoffDiaSemana === undefined || !body.handoffHora) {
    return jsonErro(422, "campos_obrigatorios");
  }
  if (body.handoffDiaSemana < 0 || body.handoffDiaSemana > 6) {
    return jsonErro(422, "dia_semana_invalido");
  }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(body.handoffHora)) {
    return jsonErro(422, "hora_invalida");
  }

  const jornada = await prisma.jornada.create({
    data: {
      nome: body.nome,
      timezone: body.timezone ?? "America/Sao_Paulo",
      handoffDiaSemana: body.handoffDiaSemana,
      handoffHora: body.handoffHora,
      ativo: body.ativo ?? true,
    },
    include: { regras: true, rodizios: true },
  });
  return jsonOk(jornada, 201);
}
