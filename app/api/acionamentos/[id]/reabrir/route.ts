import { exigirAdmin } from "@/lib/auth/guards";
import { jsonErro, jsonOk } from "@/lib/http";
import { escalonamento } from "@/lib/services/escalonamento-producao";

/** Reabrir (ADMIN): RECONHECIDO volta para ABERTO e renotifica o nível atual. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const { id } = await ctx.params;
  const r = await escalonamento().reabrir(id, guard.atual.pessoaId);
  if (r.tipo === "erro") return jsonErro(r.status, r.erro);
  return jsonOk({ id: r.acionamento.id, status: r.acionamento.status, nivelAtual: r.acionamento.nivelAtual });
}
