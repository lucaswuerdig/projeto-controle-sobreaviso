// Adaptador de voz da Infobip. Traduz e chama a API — não decide escalar,
// não grava no banco, não monta texto de negócio. traduzirWebhook é o único
// lugar que entende o formato da Infobip; nenhum campo cru sai daqui.
//
// ATENÇÃO (homologação): os nomes de campos do relatório de entrega devem
// ser validados contra a conta real antes do go-live, junto com a
// habilitação do número brasileiro. A detecção de secretária eletrônica
// (machineDetection) é OBRIGATÓRIA — caixa postal nunca pode virar ack.

import { createHmac, timingSafeEqual } from "node:crypto";
import type { EventoChamada, RequisicaoCrua } from "@/lib/domain/ports/eventos";
import type { ResultadoChamada, RoteiroVoz, VoiceProvider } from "@/lib/domain/ports/voice";

export interface ConfigInfobip {
  baseUrl: string;
  apiKey: string;
  fromNumber: string;
  webhookSecret: string;
}

export function configInfobipDoEnv(): ConfigInfobip {
  const faltando: string[] = [];
  const pega = (nome: string): string => {
    const v = process.env[nome];
    if (!v) faltando.push(nome);
    return v ?? "";
  };
  const cfg = {
    baseUrl: pega("INFOBIP_BASE_URL"),
    apiKey: pega("INFOBIP_API_KEY"),
    fromNumber: pega("INFOBIP_FROM_NUMBER"),
    webhookSecret: pega("INFOBIP_WEBHOOK_SECRET"),
  };
  if (faltando.length) {
    throw new Error(`Configuração da Infobip incompleta — faltam: ${faltando.join(", ")}`);
  }
  return cfg;
}

interface ReportInfobip {
  results?: Array<{
    messageId?: string;
    dtmfCodes?: string;
    status?: { name?: string; groupName?: string };
    error?: { name?: string; description?: string };
    voiceCall?: { duration?: number; detectedAs?: string; answeredByMachine?: boolean };
  }>;
}

export class InfobipVoiceProvider implements VoiceProvider {
  readonly nome = "infobip";

  constructor(private cfg: ConfigInfobip) {}

  async ligar(para: string, roteiro: RoteiroVoz): Promise<ResultadoChamada> {
    const res = await fetch(`${this.cfg.baseUrl}/tts/3/advanced`, {
      method: "POST",
      headers: {
        Authorization: `App ${this.cfg.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messages: [
          {
            from: this.cfg.fromNumber,
            destinations: [{ to: para }],
            text: roteiro.texto,
            language: roteiro.idioma === "pt-BR" ? "pt-br" : roteiro.idioma,
            voice: { gender: "female" },
            // coleta de DTMF: uma tecla decide
            maxDtmf: 1,
            dtmfTimeout: 10,
            repeatDtmf: roteiro.repetir,
            // caixa postal é NÃO ATENDIDA, nunca ack — detecção obrigatória
            machineDetection: "HANGUP",
            notifyUrl: roteiro.urlStatus,
            notifyContentType: "application/json",
          },
        ],
      }),
    });

    if (!res.ok) {
      const corpo = await res.text().catch(() => "");
      return { chamadaId: "", status: "REJEITADA", erro: `infobip_http_${res.status}: ${corpo.slice(0, 300)}` };
    }
    const json = (await res.json()) as { messages?: Array<{ messageId?: string }> };
    const messageId = json.messages?.[0]?.messageId;
    if (!messageId) return { chamadaId: "", status: "REJEITADA", erro: "infobip_sem_message_id" };
    return { chamadaId: messageId, status: "INICIADA" };
  }

  async encerrar(chamadaId: string): Promise<void> {
    await fetch(`${this.cfg.baseUrl}/tts/3/messages/${encodeURIComponent(chamadaId)}/hangup`, {
      method: "POST",
      headers: { Authorization: `App ${this.cfg.apiKey}` },
    }).catch(() => undefined);
  }

  verificarAssinatura(req: RequisicaoCrua): boolean {
    const recebida = req.headers["x-ib-signature"] ?? "";
    if (!recebida) return false;
    const esperada = createHmac("sha256", this.cfg.webhookSecret).update(req.corpo).digest("hex");
    const a = Buffer.from(recebida);
    const b = Buffer.from(esperada);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  traduzirWebhook(req: RequisicaoCrua): EventoChamada {
    const corpo = JSON.parse(req.corpo) as ReportInfobip;
    const r = corpo.results?.[0];
    if (!r?.messageId) throw new Error("webhook infobip sem messageId");
    const chamadaId = r.messageId;

    // Tecla apertada chega em dtmfCodes.
    if (r.dtmfCodes && r.dtmfCodes.length > 0) {
      return { tipo: "DTMF", chamadaId, tecla: r.dtmfCodes[0] };
    }

    // Secretária eletrônica detectada → CAIXA_POSTAL (tratada como não atendida).
    if (r.voiceCall?.answeredByMachine || r.voiceCall?.detectedAs === "MACHINE") {
      return { tipo: "CAIXA_POSTAL", chamadaId };
    }

    const nome = (r.status?.name ?? "").toUpperCase();
    const grupo = (r.status?.groupName ?? "").toUpperCase();

    if (nome === "NO_ANSWER" || nome === "EC_NO_ANSWER") return { tipo: "NAO_ATENDIDA", chamadaId };
    if (nome === "BUSY" || nome === "EC_DESTINATION_BUSY") return { tipo: "OCUPADO", chamadaId };
    if (nome === "ANSWERED" || grupo === "PENDING_ANSWERED") return { tipo: "ATENDIDA", chamadaId };
    if (grupo === "DELIVERED" || nome === "DELIVERED_TO_HANDSET") {
      return { tipo: "ENCERRADA", chamadaId, duracaoSeg: r.voiceCall?.duration ?? 0 };
    }
    if (grupo === "REJECTED" || grupo === "UNDELIVERABLE" || r.error?.name) {
      return { tipo: "FALHOU", chamadaId, erro: r.error?.description ?? r.error?.name ?? nome ?? "desconhecido" };
    }
    throw new Error(`webhook infobip não reconhecido: ${nome || grupo || "sem status"}`);
  }
}
