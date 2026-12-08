import { processarWebhookVoz } from "@/lib/services/webhook-voz";

/** Atendida, não atendida, ocupado, caixa postal, falhou, encerrada. */
export async function POST(req: Request, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params;
  return processarWebhookVoz(req, provider);
}
