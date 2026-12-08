// Adaptador de voz do Twilio — o segundo fornecedor que prova a promessa
// da seção 6 do PRD: trocar de provedor é mudar VOICE_PROVIDER, e nenhum
// arquivo do domínio muda. Passa a mesma suíte de contrato da Infobip.

import { createHmac, timingSafeEqual } from "node:crypto";
import type { EventoChamada, RequisicaoCrua } from "@/lib/domain/ports/eventos";
import type { ResultadoChamada, RoteiroVoz, VoiceProvider } from "@/lib/domain/ports/voice";

export interface ConfigTwilio {
  accountSid: string;
  authToken: string;
  fromNumber: string;
}

export function configTwilioDoEnv(): ConfigTwilio {
  const faltando: string[] = [];
  const pega = (nome: string): string => {
    const v = process.env[nome];
    if (!v) faltando.push(nome);
    return v ?? "";
  };
  const cfg = {
    accountSid: pega("TWILIO_ACCOUNT_SID"),
    authToken: pega("TWILIO_AUTH_TOKEN"),
    fromNumber: pega("TWILIO_FROM_NUMBER"),
  };
  if (faltando.length) {
    throw new Error(`Configuração do Twilio incompleta — faltam: ${faltando.join(", ")}`);
  }
  return cfg;
}

function escapeXml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export class TwilioVoiceProvider implements VoiceProvider {
  readonly nome = "twilio";

  constructor(private cfg: ConfigTwilio) {}

  private twiml(roteiro: RoteiroVoz): string {
    const say = `<Say language="pt-BR">${escapeXml(roteiro.texto)}</Say>`;
    const gather = `<Gather numDigits="1" timeout="10" action="${escapeXml(roteiro.urlRespostaDtmf)}" method="POST">${say}</Gather>`;
    // repete o roteiro quando não há tecla
    const repeticoes = Array.from({ length: Math.max(1, roteiro.repetir) }, () => gather).join("");
    return `<?xml version="1.0" encoding="UTF-8"?><Response>${repeticoes}</Response>`;
  }

  async ligar(para: string, roteiro: RoteiroVoz): Promise<ResultadoChamada> {
    const corpo = new URLSearchParams({
      To: para,
      From: this.cfg.fromNumber,
      Twiml: this.twiml(roteiro),
      // caixa postal é NÃO ATENDIDA, nunca ack — detecção obrigatória
      MachineDetection: "Enable",
      StatusCallback: roteiro.urlStatus,
      StatusCallbackMethod: "POST",
    });
    for (const ev of ["initiated", "ringing", "answered", "completed"]) {
      corpo.append("StatusCallbackEvent", ev);
    }

    const auth = Buffer.from(`${this.cfg.accountSid}:${this.cfg.authToken}`).toString("base64");
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(this.cfg.accountSid)}/Calls.json`,
      {
        method: "POST",
        headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
        body: corpo.toString(),
      }
    );
    if (!res.ok) {
      const texto = await res.text().catch(() => "");
      return { chamadaId: "", status: "REJEITADA", erro: `twilio_http_${res.status}: ${texto.slice(0, 300)}` };
    }
    const json = (await res.json()) as { sid?: string };
    if (!json.sid) return { chamadaId: "", status: "REJEITADA", erro: "twilio_sem_sid" };
    return { chamadaId: json.sid, status: "INICIADA" };
  }

  async encerrar(chamadaId: string): Promise<void> {
    const auth = Buffer.from(`${this.cfg.accountSid}:${this.cfg.authToken}`).toString("base64");
    await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(this.cfg.accountSid)}/Calls/${encodeURIComponent(chamadaId)}.json`,
      {
        method: "POST",
        headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
        body: "Status=completed",
      }
    ).catch(() => undefined);
  }

  /** X-Twilio-Signature: base64(HMAC-SHA1(url + params ordenados, authToken)). */
  verificarAssinatura(req: RequisicaoCrua): boolean {
    const recebida = req.headers["x-twilio-signature"] ?? "";
    if (!recebida || !req.url) return false;
    const params = new URLSearchParams(req.corpo);
    const chaves = [...params.keys()].sort();
    let dados = req.url;
    for (const k of chaves) dados += k + (params.get(k) ?? "");
    const esperada = createHmac("sha1", this.cfg.authToken).update(dados).digest("base64");
    const a = Buffer.from(recebida);
    const b = Buffer.from(esperada);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  traduzirWebhook(req: RequisicaoCrua): EventoChamada {
    const p = new URLSearchParams(req.corpo);
    const chamadaId = p.get("CallSid") ?? "";
    if (!chamadaId) throw new Error("webhook twilio sem CallSid");

    const digits = p.get("Digits");
    if (digits) return { tipo: "DTMF", chamadaId, tecla: digits[0] };

    const answeredBy = (p.get("AnsweredBy") ?? "").toLowerCase();
    if (answeredBy.startsWith("machine") || answeredBy === "fax") {
      return { tipo: "CAIXA_POSTAL", chamadaId };
    }

    const status = (p.get("CallStatus") ?? "").toLowerCase();
    switch (status) {
      case "in-progress":
      case "answered":
        return { tipo: "ATENDIDA", chamadaId };
      case "no-answer":
        return { tipo: "NAO_ATENDIDA", chamadaId };
      case "busy":
        return { tipo: "OCUPADO", chamadaId };
      case "failed":
      case "canceled":
        return { tipo: "FALHOU", chamadaId, erro: p.get("ErrorMessage") ?? status };
      case "completed":
        return { tipo: "ENCERRADA", chamadaId, duracaoSeg: Number(p.get("CallDuration") ?? 0) };
      default:
        throw new Error(`webhook twilio não reconhecido: ${status || "sem CallStatus"}`);
    }
  }
}
