// T1 — contrato de providers de voz: TODA implementação registrada traduz
// os webhooks do seu fornecedor para o MESMO vocabulário de EventoChamada.
// É o que garante que trocar de fornecedor (VOICE_PROVIDER) não quebra o
// escalonamento. Roda contra Infobip, Twilio e o fake.

import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { EventoChamada, RequisicaoCrua } from "@/lib/domain/ports/eventos";
import type { VoiceProvider } from "@/lib/domain/ports/voice";
import { FakeVoiceProvider } from "@/lib/providers/fake/voice";
import { InfobipVoiceProvider } from "@/lib/providers/infobip/voice";
import { TwilioVoiceProvider } from "@/lib/providers/twilio/voice";

type Caso =
  | "ATENDIDA"
  | "DTMF"
  | "NAO_ATENDIDA"
  | "OCUPADO"
  | "CAIXA_POSTAL"
  | "FALHOU"
  | "ENCERRADA";

const CASOS: Caso[] = ["ATENDIDA", "DTMF", "NAO_ATENDIDA", "OCUPADO", "CAIXA_POSTAL", "FALHOU", "ENCERRADA"];

interface Implementacao {
  nome: string;
  provider: VoiceProvider;
  /** Monta a requisição crua COM assinatura válida para o caso. */
  webhook(caso: Caso, chamadaId: string): RequisicaoCrua;
  /** A mesma requisição com assinatura inválida. */
  webhookAssinaturaInvalida(chamadaId: string): RequisicaoCrua;
}

// ───────────────────────── fake ─────────────────────────

const fake = new FakeVoiceProvider();
function corpoFake(caso: Caso, id: string): string {
  const mapa: Record<Caso, Record<string, unknown>> = {
    ATENDIDA: { evento: "atendida", id },
    DTMF: { evento: "dtmf", id, tecla: "1" },
    NAO_ATENDIDA: { evento: "nao_atendida", id },
    OCUPADO: { evento: "ocupado", id },
    CAIXA_POSTAL: { evento: "caixa_postal", id },
    FALHOU: { evento: "falhou", id, erro: "boom" },
    ENCERRADA: { evento: "encerrada", id, duracao: 42 },
  };
  return JSON.stringify(mapa[caso]);
}

// ───────────────────────── infobip ─────────────────────────

const SEGREDO_INFOBIP = "segredo-teste";
const infobip = new InfobipVoiceProvider({
  baseUrl: "https://api.infobip.test",
  apiKey: "chave",
  fromNumber: "+5551000000000",
  webhookSecret: SEGREDO_INFOBIP,
});

function corpoInfobip(caso: Caso, messageId: string): string {
  const mapa: Record<Caso, Record<string, unknown>> = {
    ATENDIDA: { results: [{ messageId, status: { name: "ANSWERED" } }] },
    DTMF: { results: [{ messageId, dtmfCodes: "1" }] },
    NAO_ATENDIDA: { results: [{ messageId, status: { name: "NO_ANSWER" } }] },
    OCUPADO: { results: [{ messageId, status: { name: "BUSY" } }] },
    CAIXA_POSTAL: { results: [{ messageId, status: { name: "ANSWERED" }, voiceCall: { answeredByMachine: true } }] },
    FALHOU: { results: [{ messageId, status: { groupName: "REJECTED" }, error: { name: "EC_ERR", description: "boom" } }] },
    ENCERRADA: { results: [{ messageId, status: { groupName: "DELIVERED" }, voiceCall: { duration: 42 } }] },
  };
  return JSON.stringify(mapa[caso]);
}

function assinaturaInfobip(corpo: string): string {
  return createHmac("sha256", SEGREDO_INFOBIP).update(corpo).digest("hex");
}

// ───────────────────────── twilio ─────────────────────────

const AUTH_TOKEN_TWILIO = "token-teste";
const URL_TWILIO = "https://app.test/api/webhooks/voz/twilio/status";
const twilio = new TwilioVoiceProvider({
  accountSid: "AC-teste",
  authToken: AUTH_TOKEN_TWILIO,
  fromNumber: "+5551000000000",
});

function corpoTwilio(caso: Caso, callSid: string): string {
  const mapa: Record<Caso, Record<string, string>> = {
    ATENDIDA: { CallSid: callSid, CallStatus: "in-progress" },
    DTMF: { CallSid: callSid, Digits: "1" },
    NAO_ATENDIDA: { CallSid: callSid, CallStatus: "no-answer" },
    OCUPADO: { CallSid: callSid, CallStatus: "busy" },
    CAIXA_POSTAL: { CallSid: callSid, CallStatus: "in-progress", AnsweredBy: "machine_start" },
    FALHOU: { CallSid: callSid, CallStatus: "failed", ErrorMessage: "boom" },
    ENCERRADA: { CallSid: callSid, CallStatus: "completed", CallDuration: "42" },
  };
  return new URLSearchParams(mapa[caso]).toString();
}

function assinaturaTwilio(url: string, corpo: string): string {
  const params = new URLSearchParams(corpo);
  const chaves = [...params.keys()].sort();
  let dados = url;
  for (const k of chaves) dados += k + (params.get(k) ?? "");
  return createHmac("sha1", AUTH_TOKEN_TWILIO).update(dados).digest("base64");
}

// ───────────────────────── suíte única, rodada contra todas ─────────────────────────

const implementacoes: Implementacao[] = [
  {
    nome: "fake",
    provider: fake,
    webhook: (caso, id) => ({ headers: { "x-fake-signature": "fake" }, corpo: corpoFake(caso, id) }),
    webhookAssinaturaInvalida: (id) => ({ headers: { "x-fake-signature": "errada" }, corpo: corpoFake("ATENDIDA", id) }),
  },
  {
    nome: "infobip",
    provider: infobip,
    webhook: (caso, id) => {
      const corpo = corpoInfobip(caso, id);
      return { headers: { "x-ib-signature": assinaturaInfobip(corpo) }, corpo };
    },
    webhookAssinaturaInvalida: (id) => ({
      headers: { "x-ib-signature": "0".repeat(64) },
      corpo: corpoInfobip("ATENDIDA", id),
    }),
  },
  {
    nome: "twilio",
    provider: twilio,
    webhook: (caso, id) => {
      const corpo = corpoTwilio(caso, id);
      return { headers: { "x-twilio-signature": assinaturaTwilio(URL_TWILIO, corpo) }, corpo, url: URL_TWILIO };
    },
    webhookAssinaturaInvalida: (id) => ({
      headers: { "x-twilio-signature": "assinatura-errada" },
      corpo: corpoTwilio("ATENDIDA", id),
      url: URL_TWILIO,
    }),
  },
];

describe.each(implementacoes)("T1 — contrato do provider $nome", (impl) => {
  it.each(CASOS)("traduz o webhook de %s para o vocabulário do domínio", (caso) => {
    const evento: EventoChamada = impl.provider.traduzirWebhook(impl.webhook(caso, "chamada-1"));
    expect(evento.tipo).toBe(caso);
    expect(evento.chamadaId).toBe("chamada-1");
    if (evento.tipo === "DTMF") expect(evento.tecla).toBe("1");
    if (evento.tipo === "FALHOU") expect(evento.erro).toBeTruthy();
    if (evento.tipo === "ENCERRADA") expect(evento.duracaoSeg).toBe(42);
  });

  it("caixa postal NUNCA vira ATENDIDA", () => {
    const evento = impl.provider.traduzirWebhook(impl.webhook("CAIXA_POSTAL", "chamada-2"));
    expect(evento.tipo).toBe("CAIXA_POSTAL");
  });

  it("aceita assinatura válida e recusa inválida", () => {
    expect(impl.provider.verificarAssinatura(impl.webhook("ATENDIDA", "chamada-3"))).toBe(true);
    expect(impl.provider.verificarAssinatura(impl.webhookAssinaturaInvalida("chamada-3"))).toBe(false);
  });

  it("webhook sem assinatura nenhuma é recusado", () => {
    const req = impl.webhook("ATENDIDA", "chamada-4");
    expect(impl.provider.verificarAssinatura({ ...req, headers: {} })).toBe(false);
  });
});
