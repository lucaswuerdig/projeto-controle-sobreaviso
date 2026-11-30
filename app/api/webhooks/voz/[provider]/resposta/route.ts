import { processarWebhookVoz } from "@/lib/services/webhook-voz";

/** Tecla do DTMF. Público, com verificação de assinatura obrigatória. */
export async function POST(req: Request, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params;
  return processarWebhookVoz(req, provider);
}
