// Adaptador de mensagens (SMS e WhatsApp) da Infobip.

import type { Mensagem, MessagingProvider, ResultadoMensagem } from "@/lib/domain/ports/messaging";
import type { ConfigInfobip } from "./voice";

export class InfobipMessagingProvider implements MessagingProvider {
  readonly nome = "infobip";

  constructor(private cfg: ConfigInfobip) {}

  private async post(caminho: string, body: unknown): Promise<Response> {
    return fetch(`${this.cfg.baseUrl}${caminho}`, {
      method: "POST",
      headers: { Authorization: `App ${this.cfg.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async enviarSms(para: string, mensagem: Mensagem): Promise<ResultadoMensagem> {
    const res = await this.post("/sms/2/text/advanced", {
      messages: [{ from: this.cfg.fromNumber, destinations: [{ to: para }], text: mensagem.texto }],
    });
    if (!res.ok) return { mensagemId: "", status: "REJEITADA", erro: `infobip_http_${res.status}` };
    const json = (await res.json()) as { messages?: Array<{ messageId?: string }> };
    const id = json.messages?.[0]?.messageId ?? "";
    return id ? { mensagemId: id, status: "ENVIADA" } : { mensagemId: "", status: "REJEITADA", erro: "sem_message_id" };
  }

  async enviarWhatsapp(para: string, mensagem: Mensagem): Promise<ResultadoMensagem> {
    const res = await this.post("/whatsapp/1/message/text", {
      from: this.cfg.fromNumber,
      to: para,
      content: { text: mensagem.texto },
    });
    if (!res.ok) return { mensagemId: "", status: "REJEITADA", erro: `infobip_http_${res.status}` };
    const json = (await res.json()) as { messageId?: string };
    return json.messageId
      ? { mensagemId: json.messageId, status: "ENVIADA" }
      : { mensagemId: "", status: "REJEITADA", erro: "sem_message_id" };
  }
}
