// Porta de mensagens (SMS e WhatsApp). Quem manda mensagem não sabe ligar.

export interface Mensagem {
  texto: string;
  /** Link para abrir o chamado. */
  url?: string;
}

export interface ResultadoMensagem {
  mensagemId: string;
  status: "ENVIADA" | "REJEITADA";
  erro?: string;
}

export interface MessagingProvider {
  readonly nome: string;
  enviarSms(para: string, mensagem: Mensagem): Promise<ResultadoMensagem>;
  enviarWhatsapp(para: string, mensagem: Mensagem): Promise<ResultadoMensagem>;
}
