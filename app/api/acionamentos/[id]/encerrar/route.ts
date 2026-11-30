import { exigirSessao } from "@/lib/auth/guards";
import { jsonErro, jsonOk } from "@/lib/http";
import { escalonamento } from "@/lib/services/escalonamento-producao";

/** Encerrar exige RECONHECIDO; um ADMIN pode encerrar direto de ABERTO. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirSessao();
  if (!guard.ok) return guard.resposta;

  const { id } = await ctx.params;
  const r = await escalonamento().encerrar(id, guard.atual.pessoaId, guard.atual.papel === "ADMIN");
  if (r.tipo === "erro") return jsonErro(r.status, r.erro);
  return jsonOk({ id: r.acionamento.id, status: r.acionamento.status, encerradoEm: r.acionamento.encerradoEm });
}
