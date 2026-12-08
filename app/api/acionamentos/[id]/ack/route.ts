import { exigirSessao } from "@/lib/auth/guards";
import { jsonErro, jsonOk } from "@/lib/http";
import { escalonamento } from "@/lib/services/escalonamento-producao";

/** Ack pela web — mesma transição de domínio da voz e do Slack. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirSessao();
  if (!guard.ok) return guard.resposta;

  const { id } = await ctx.params;
  const r = await escalonamento().ack(id, guard.atual.pessoaId, "WEB");
  if (r.tipo === "erro") return jsonErro(r.status, r.erro);
  return jsonOk({
    id: r.acionamento.id,
    status: r.acionamento.status,
    reconhecidoPorId: r.acionamento.reconhecidoPorId,
    jaAssumidoPor: r.jaAssumidoPor ?? null,
  });
}
