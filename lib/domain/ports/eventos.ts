// Vocabulário de eventos do domínio. É NOSSO, não do fornecedor:
// traduzirWebhook é o único lugar do código que entende o formato da
// Infobip, do Twilio ou do Slack. Nenhum campo cru atravessa esta fronteira.

export type ChamadaId = string;

/** Requisição HTTP crua entregue a um adaptador para verificação e tradução. */
export interface RequisicaoCrua {
  /** Headers com chaves minúsculas. */
  headers: Record<string, string>;
  /** Corpo bruto, exatamente como recebido (necessário para HMAC). */
  corpo: string;
  /** URL completa da requisição (alguns provedores assinam a URL). */
  url?: string;
}

export type EventoChamada =
  | { tipo: "ATENDIDA"; chamadaId: ChamadaId }
  | { tipo: "DTMF"; chamadaId: ChamadaId; tecla: string }
  | { tipo: "NAO_ATENDIDA"; chamadaId: ChamadaId }
  | { tipo: "OCUPADO"; chamadaId: ChamadaId }
  | { tipo: "CAIXA_POSTAL"; chamadaId: ChamadaId }
  | { tipo: "FALHOU"; chamadaId: ChamadaId; erro: string }
  | { tipo: "ENCERRADA"; chamadaId: ChamadaId; duracaoSeg: number };

/** Clique num botão da mensagem do Slack, já traduzido. */
export interface EventoChat {
  tipo: "ACAO";
  acao: "ASSUMIR" | "ESCALAR" | "ENCERRAR";
  acionamentoId: string;
  usuarioChatId: string;
  /** Chave para deduplicar reenvios (X-Slack-Retry-Num etc.). */
  chaveIdempotencia: string;
}
