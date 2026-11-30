// Adaptador do Slack. Uma mensagem por chamado que se ATUALIZA (chat.update)
// — o canal mostra o estado atual, não uma pilha de avisos. A timeline vai
// na thread. Slack NUNCA é caminho crítico: quem trata erro é o serviço.

import { createHmac, timingSafeEqual } from "node:crypto";
import type { ChatProvider, MensagemChat, RefMensagem } from "@/lib/domain/ports/chat";
import type { EventoChat, RequisicaoCrua } from "@/lib/domain/ports/eventos";

export interface ConfigSlack {
  botToken: string;
  signingSecret: string;
}

export function configSlackDoEnv(): ConfigSlack {
  const faltando: string[] = [];
  const pega = (nome: string): string => {
    const v = process.env[nome];
    if (!v) faltando.push(nome);
    return v ?? "";
  };
  const cfg = { botToken: pega("SLACK_BOT_TOKEN"), signingSecret: pega("SLACK_SIGNING_SECRET") };
  if (faltando.length) {
    throw new Error(`Configuração do Slack incompleta — faltam: ${faltando.join(", ")}`);
  }
  return cfg;
}

type Bloco = Record<string, unknown>;

function blocos(msg: MensagemChat, acionamentoId: string): Bloco[] {
  const corpo = msg.campos.map((c) => `*${c.rotulo}*  ${c.valor}`).join("\n");
  const saida: Bloco[] = [
    { type: "header", text: { type: "plain_text", text: msg.titulo, emoji: true } },
    { type: "section", text: { type: "mrkdwn", text: `*${msg.subtitulo}*\n\n${corpo}` } },
  ];
  if (msg.botoes.length) {
    saida.push({
      type: "actions",
      elements: msg.botoes.map((b) =>
        "url" in b && b.url
          ? { type: "button", text: { type: "plain_text", text: b.rotulo, emoji: true }, url: b.url }
          : {
              type: "button",
              text: { type: "plain_text", text: b.rotulo, emoji: true },
              action_id: (b as { acao: string }).acao,
              value: acionamentoId,
              ...((b as { acao: string }).acao === "ASSUMIR" ? { style: "primary" } : {}),
            }
      ),
    });
  }
  return saida;
}

export class SlackChatProvider implements ChatProvider {
  readonly nome = "slack";

  constructor(private cfg: ConfigSlack) {}

  private async api(metodo: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
    const res = await fetch(`https://slack.com/api/${metodo}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.cfg.botToken}`,
        "Content-Type": "application/json; charset=utf-8",
      },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as Record<string, unknown> & { ok?: boolean; error?: string };
    if (!res.ok || !json.ok) {
      throw new Error(`slack_${metodo}_falhou: ${json.error ?? res.status}`);
    }
    return json;
  }

  async publicar(canal: string, mensagem: MensagemChat, acionamentoId: string): Promise<RefMensagem> {
    const json = await this.api("chat.postMessage", {
      channel: canal,
      text: mensagem.texto,
      blocks: blocos(mensagem, acionamentoId),
      unfurl_links: false,
    });
    return { canalId: String(json.channel), ts: String(json.ts) };
  }

  async atualizar(ref: RefMensagem, mensagem: MensagemChat, acionamentoId: string): Promise<void> {
    await this.api("chat.update", {
      channel: ref.canalId,
      ts: ref.ts,
      text: mensagem.texto,
      blocks: blocos(mensagem, acionamentoId),
    });
  }

  async responderThread(ref: RefMensagem, texto: string): Promise<void> {
    await this.api("chat.postMessage", { channel: ref.canalId, thread_ts: ref.ts, text: texto });
  }

  /** Assinatura v0 do Slack, com janela de 5 min contra replay. */
  verificarAssinatura(req: RequisicaoCrua): boolean {
    const ts = req.headers["x-slack-request-timestamp"] ?? "";
    const recebida = req.headers["x-slack-signature"] ?? "";
    if (!ts || !recebida) return false;
    const idade = Math.abs(Date.now() / 1000 - Number(ts));
    if (!Number.isFinite(idade) || idade > 300) return false;
    const esperada =
      "v0=" + createHmac("sha256", this.cfg.signingSecret).update(`v0:${ts}:${req.corpo}`).digest("hex");
    const a = Buffer.from(recebida);
    const b = Buffer.from(esperada);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  traduzirWebhook(req: RequisicaoCrua): EventoChat {
    // Interatividade chega como form-encoded: payload=<json>
    const params = new URLSearchParams(req.corpo);
    const cru = params.get("payload");
    if (!cru) throw new Error("webhook slack sem payload");
    const payload = JSON.parse(cru) as {
      type?: string;
      user?: { id?: string };
      actions?: Array<{ action_id?: string; value?: string; action_ts?: string }>;
    };
    const acao = payload.actions?.[0];
    const actionId = (acao?.action_id ?? "").toUpperCase();
    if (actionId !== "ASSUMIR" && actionId !== "ESCALAR" && actionId !== "ENCERRAR") {
      throw new Error(`ação slack desconhecida: ${acao?.action_id ?? "nenhuma"}`);
    }
    if (!acao?.value || !payload.user?.id) throw new Error("payload slack incompleto");
    return {
      tipo: "ACAO",
      acao: actionId,
      acionamentoId: acao.value,
      usuarioChatId: payload.user.id,
      // action_ts identifica o clique; reenvios (X-Slack-Retry-Num) repetem o mesmo.
      chaveIdempotencia: `${payload.user.id}:${actionId}:${acao.value}:${acao.action_ts ?? ""}`,
    };
  }

  async emailDoUsuario(usuarioChatId: string): Promise<string | null> {
    const res = await fetch(
      `https://slack.com/api/users.info?user=${encodeURIComponent(usuarioChatId)}`,
      { headers: { Authorization: `Bearer ${this.cfg.botToken}` } }
    );
    const json = (await res.json()) as { ok?: boolean; user?: { profile?: { email?: string } } };
    if (!json.ok) return null;
    return json.user?.profile?.email?.toLowerCase() ?? null;
  }
}
