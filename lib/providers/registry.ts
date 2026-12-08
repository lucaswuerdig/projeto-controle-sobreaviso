// Registro e seleção de providers. Trocar de fornecedor é mudar uma
// variável de ambiente; adicionar um é escrever uma classe e registrar
// aqui — nenhum arquivo do domínio muda.

import type { ChatProvider } from "@/lib/domain/ports/chat";
import type { MessagingProvider } from "@/lib/domain/ports/messaging";
import type { VoiceProvider } from "@/lib/domain/ports/voice";
import { FakeVoiceProvider } from "./fake/voice";
import { InfobipMessagingProvider } from "./infobip/messaging";
import { InfobipVoiceProvider, configInfobipDoEnv } from "./infobip/voice";
import { SlackChatProvider, configSlackDoEnv } from "./slack/chat";
import { TwilioVoiceProvider, configTwilioDoEnv } from "./twilio/voice";

// Fábricas preguiçosas: cada adaptador valida a própria configuração na
// primeira construção e falha cedo, com mensagem clara, se faltar variável.
const fabricasVoz = new Map<string, () => VoiceProvider>([
  ["infobip", () => new InfobipVoiceProvider(configInfobipDoEnv())],
  ["twilio", () => new TwilioVoiceProvider(configTwilioDoEnv())],
  ["fake", () => new FakeVoiceProvider()],
]);

const fabricasMensagens = new Map<string, () => MessagingProvider>([
  ["infobip", () => new InfobipMessagingProvider(configInfobipDoEnv())],
]);

const cacheVoz = new Map<string, VoiceProvider>();
let cacheMensagens: MessagingProvider | null | undefined;
let cacheChat: ChatProvider | null | undefined;

export function voiceProviderPorNome(nome: string): VoiceProvider {
  const existente = cacheVoz.get(nome);
  if (existente) return existente;
  const fabrica = fabricasVoz.get(nome);
  if (!fabrica) throw new Error(`Provider de voz desconhecido: ${nome}`);
  const p = fabrica();
  cacheVoz.set(nome, p);
  return p;
}

export function voiceProvider(): VoiceProvider {
  return voiceProviderPorNome(process.env.VOICE_PROVIDER ?? "infobip");
}

export function messagingProvider(): MessagingProvider | null {
  if (cacheMensagens !== undefined) return cacheMensagens;
  const nome = process.env.MESSAGING_PROVIDER;
  if (!nome) {
    cacheMensagens = null;
    return null;
  }
  const fabrica = fabricasMensagens.get(nome);
  if (!fabrica) throw new Error(`Provider de mensagens desconhecido: ${nome}`);
  cacheMensagens = fabrica();
  return cacheMensagens;
}

export function chatProvider(): ChatProvider | null {
  if (cacheChat !== undefined) return cacheChat;
  if (!process.env.SLACK_BOT_TOKEN) {
    cacheChat = null;
    return null;
  }
  cacheChat = new SlackChatProvider(configSlackDoEnv());
  return cacheChat;
}
