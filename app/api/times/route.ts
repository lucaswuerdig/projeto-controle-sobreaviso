import { prisma } from "@/lib/db";
import { exigirAdmin, exigirSessao } from "@/lib/auth/guards";
import { jsonErro, jsonOk, lerJson } from "@/lib/http";

export async function GET() {
  const guard = await exigirSessao();
  if (!guard.ok) return guard.resposta;

  const times = await prisma.time.findMany({
    include: {
      membros: { include: { pessoa: { select: { id: true, nome: true, email: true } } } },
      duplas: {
        orderBy: { ordem: "asc" },
        include: {
          primario: { select: { id: true, nome: true } },
          secundario: { select: { id: true, nome: true } },
        },
      },
    },
  });
  return jsonOk(times);
}

export async function POST(req: Request) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const body = await lerJson<{ nome?: string }>(req);
  if (!body?.nome) return jsonErro(422, "campos_obrigatorios");

  const time = await prisma.time.create({ data: { nome: body.nome } });
  return jsonOk(time, 201);
}
