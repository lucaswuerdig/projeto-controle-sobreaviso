import { exigirAdmin } from "@/lib/auth/guards";
import { excluirSubstituicao } from "@/lib/services/substituicoes";
import { jsonErro, jsonOk } from "@/lib/http";

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const { id } = await ctx.params;
  const resultado = await excluirSubstituicao(id);
  if (resultado.tipo === "erro") {
    return jsonErro(resultado.status, resultado.erro, resultado.contexto);
  }
  return jsonOk({ ok: true });
}
