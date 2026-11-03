import { prisma } from "@/lib/db";
import { exigirAdmin } from "@/lib/auth/guards";
import { jsonErro, jsonOk, lerJson } from "@/lib/http";

export async function GET() {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const feriados = await prisma.feriado.findMany({ orderBy: { data: "asc" } });
  return jsonOk(feriados);
}

export async function POST(req: Request) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const body = await lerJson<{
    data?: string;
    nome?: string;
    estendeTurnoAnterior?: boolean;
  }>(req);
  if (!body?.data || !body.nome) return jsonErro(422, "campos_obrigatorios");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(body.data)) return jsonErro(422, "data_invalida");

  const data = new Date(`${body.data}T00:00:00.000Z`);
  const existente = await prisma.feriado.findUnique({ where: { data } });
  if (existente) return jsonErro(409, "feriado_ja_existe");

  const feriado = await prisma.feriado.create({
    data: { data, nome: body.nome, estendeTurnoAnterior: body.estendeTurnoAnterior ?? false },
  });
  return jsonOk(feriado, 201);
}
