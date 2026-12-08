import { exigirSessao } from "@/lib/auth/guards";
import { jsonErro, jsonOk } from "@/lib/http";
import { escalonamento } from "@/lib/services/escalonamento-producao";

/** Escala já para o próximo nível, pulando a espera. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirSessao();
  if (!guard.ok) return guard.resposta;

  const { id } = await ctx.params;
  const r = await escalonamento().escalarAgora(id, guard.atual.pessoaId, "WEB");
  if (r.tipo === "erro") return jsonErro(r.status, r.erro);
  return jsonOk({ id: r.acionamento.id, status: r.acionamento.status, nivelAtual: r.acionamento.nivelAtual });
}
