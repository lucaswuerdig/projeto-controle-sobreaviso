import { prisma } from "@/lib/db";
import { exigirAdmin, exigirSessao } from "@/lib/auth/guards";
import { jsonErro, jsonOk, lerJson } from "@/lib/http";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirSessao();
  if (!guard.ok) return guard.resposta;

  const { id } = await ctx.params;
  const membros = await prisma.timeMembro.findMany({
    where: { timeId: id },
    include: { pessoa: { select: { id: true, nome: true, email: true } } },
  });
  return jsonOk(membros);
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const { id } = await ctx.params;
  const body = await lerJson<{ pessoaId?: string }>(req);
  if (!body?.pessoaId) return jsonErro(422, "campos_obrigatorios");

  const [time, pessoa] = await Promise.all([
    prisma.time.findUnique({ where: { id } }),
    prisma.pessoa.findUnique({ where: { id: body.pessoaId } }),
  ]);
  if (!time) return jsonErro(404, "time_nao_encontrado");
  if (!pessoa) return jsonErro(404, "pessoa_nao_encontrada");

  const existente = await prisma.timeMembro.findUnique({
    where: { timeId_pessoaId: { timeId: id, pessoaId: body.pessoaId } },
  });
  if (existente) return jsonErro(409, "membro_ja_existe");

  const membro = await prisma.timeMembro.create({
    data: { timeId: id, pessoaId: body.pessoaId },
  });
  return jsonOk(membro, 201);
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const { id } = await ctx.params;
  const pessoaId = new URL(req.url).searchParams.get("pessoaId");
  if (!pessoaId) return jsonErro(422, "campos_obrigatorios");

  const existente = await prisma.timeMembro.findUnique({
    where: { timeId_pessoaId: { timeId: id, pessoaId } },
  });
  if (!existente) return jsonErro(404, "membro_nao_encontrado");

  await prisma.timeMembro.delete({
    where: { timeId_pessoaId: { timeId: id, pessoaId } },
  });
  return jsonOk({ ok: true });
}
