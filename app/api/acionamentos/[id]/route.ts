import { exigirAdmin } from "@/lib/auth/guards";
import { atualizarAcionamento, excluirAcionamento } from "@/lib/services/acionamentos";
import { dataValida, jsonErro, jsonOk, lerJson } from "@/lib/http";
import type { Severidade } from "@prisma/client";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const { id } = await ctx.params;
  const body = await lerJson<{
    pessoaId?: string;
    severidade?: Severidade;
    titulo?: string;
    descricao?: string | null;
    abertoEm?: string;
    encerradoEm?: string;
  }>(req);
  if (!body) return jsonErro(400, "corpo_invalido");

  const resultado = await atualizarAcionamento(id, {
    ...(body.pessoaId !== undefined ? { pessoaId: body.pessoaId } : {}),
    ...(body.severidade !== undefined ? { severidade: body.severidade } : {}),
    ...(body.titulo !== undefined ? { titulo: body.titulo } : {}),
    ...(body.descricao !== undefined ? { descricao: body.descricao } : {}),
    ...(body.abertoEm !== undefined ? { abertoEm: dataValida(body.abertoEm) ?? undefined } : {}),
    ...(body.encerradoEm !== undefined
      ? { encerradoEm: dataValida(body.encerradoEm) ?? undefined }
      : {}),
  });
  if (resultado.tipo === "erro") {
    return jsonErro(resultado.status, resultado.erro, resultado.contexto);
  }
  return jsonOk(resultado.acionamento);
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const { id } = await ctx.params;
  const resultado = await excluirAcionamento(id);
  if (resultado.tipo === "erro") {
    return jsonErro(resultado.status, resultado.erro, resultado.contexto);
  }
  return jsonOk({ ok: true });
}
