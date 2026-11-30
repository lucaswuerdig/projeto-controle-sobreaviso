// Porta de chat (Slack hoje). O chat acompanha e recebe ack — NUNCA é
// caminho crítico: se falhar, o acionamento segue e a ligação acontece.

import type { EventoChat, RequisicaoCrua } from "./eventos";

/**
 * Mensagem estruturada, agnóstica de fornecedor. O adaptador converte
 * para Block Kit (ou o formato de quem for).
 */
export interface MensagemChat {
  /** Texto de fallback (notificações, clientes sem blocos). */
  texto: string;
  /** Linhas rótulo→valor exibidas no corpo. */
  campos: Array<{ rotulo: string; valor: string }>;
  /** Título com emblema de estado, ex.: "🔴 Sobreaviso acionado · P1". */
  titulo: string;
  subtitulo: string;
  /** Botões de ação; `acao` volta no EventoChat. */
  botoes: Array<{ rotulo: string; acao: "ASSUMIR" | "ESCALAR" | "ENCERRAR"; url?: never } | { rotulo: string; url: string }>;
}

export interface RefMensagem {
  canalId: string;
  ts: string;
}

export interface ChatProvider {
  readonly nome: string;
  publicar(canal: string, mensagem: MensagemChat, acionamentoId: string): Promise<RefMensagem>;
  atualizar(ref: RefMensagem, mensagem: MensagemChat, acionamentoId: string): Promise<void>;
  responderThread(ref: RefMensagem, texto: string): Promise<void>;
  verificarAssinatura(req: RequisicaoCrua): boolean;
  traduzirWebhook(req: RequisicaoCrua): EventoChat;
  /** Resolve o usuário do chat para o e-mail corporativo. */
  emailDoUsuario(usuarioChatId: string): Promise<string | null>;
}
