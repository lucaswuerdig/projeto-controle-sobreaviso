// Montagem do EscalonamentoService de produção: repositório Prisma e
// providers resolvidos pelo registry (VOICE_PROVIDER etc.).

import { TZ_PADRAO } from "@/lib/http";
import { chatProvider, messagingProvider, voiceProvider } from "@/lib/providers/registry";
import { PrismaEscalonamentoRepo } from "@/lib/repo/prisma-escalonamento";
import { EscalonamentoService } from "./escalonamento";

let servico: EscalonamentoService | null = null;

export function baseUrl(): string {
  return (
    process.env.APP_BASE_URL ??
    process.env.NEXTAUTH_URL ??
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000")
  );
}

export function escalonamento(): EscalonamentoService {
  if (servico) return servico;
  servico = new EscalonamentoService({
    repo: new PrismaEscalonamentoRepo(),
    voz: voiceProvider,
    chat: chatProvider,
    mensagens: messagingProvider,
    agora: () => new Date(),
    baseUrl: baseUrl(),
    canalSlack: process.env.SLACK_CANAL_ACIONAMENTOS ?? null,
    canalLideranca: process.env.SLACK_CANAL_LIDERANCA ?? null,
    timezone: TZ_PADRAO,
  });
  return servico;
}
