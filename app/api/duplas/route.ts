import { prisma } from "@/lib/db";
import { exigirAdmin, exigirSessao } from "@/lib/auth/guards";
import { jsonErro, jsonOk, lerJson } from "@/lib/http";

export async function GET() {
  const guard = await exigirSessao();
  if (!guard.ok) return guard.resposta;

  const duplas = await prisma.dupla.findMany({
    orderBy: { ordem: "asc" },
    include: {
      primario: { select: { id: true, nome: true } },
      secundario: { select: { id: true, nome: true } },
    },
  });
  return jsonOk(duplas);
}

export async function POST(req: Request) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const body = await lerJson<{
    timeId?: string;
    ordem?: number;
    primarioId?: string;
    secundarioId?: string;
  }>(req);
  if (!body?.timeId || body.ordem === undefined || !body.primarioId || !body.secundarioId) {
    return jsonErro(422, "campos_obrigatorios");
  }
  // V1 — pessoa não pode ser primário e secundário da mesma dupla
  if (body.primarioId === body.secundarioId) {
    return jsonErro(422, "primario_igual_secundario");
  }

  const dupla = await prisma.dupla.create({
    data: {
      timeId: body.timeId,
      ordem: body.ordem,
      primarioId: body.primarioId,
      secundarioId: body.secundarioId,
    },
    include: {
      primario: { select: { id: true, nome: true } },
      secundario: { select: { id: true, nome: true } },
    },
  });
  return jsonOk(dupla, 201);
}
