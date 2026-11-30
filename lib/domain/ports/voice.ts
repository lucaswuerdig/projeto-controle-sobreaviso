// Porta de voz — o domínio define, o fornecedor implementa.
// O adaptador traduz e chama a API. Ele não decide escalar, não grava no
// banco, não monta texto de negócio e não sabe o que é um turno.

import type { ChamadaId, EventoChamada, RequisicaoCrua } from "./eventos";

export type { ChamadaId } from "./eventos";

export interface OpcaoDtmf {
  tecla: string; // "1", "2"
  acao: "ASSUMIR" | "ESCALAR";
}

export interface RoteiroVoz {
  texto: string; // falado por TTS
  idioma: string; // "pt-BR"
  opcoes: OpcaoDtmf[];
  repetir: number; // repetições sem resposta
  urlRespostaDtmf: string;
  urlStatus: string;
}

export interface ResultadoChamada {
  chamadaId: ChamadaId;
  status: "INICIADA" | "REJEITADA";
  erro?: string;
}

export interface VoiceProvider {
  readonly nome: string;
  /**
   * Dispara a ligação. A detecção de secretária eletrônica é OBRIGATÓRIA:
   * caixa postal precisa chegar como CAIXA_POSTAL, nunca como ATENDIDA.
   */
  ligar(para: string, roteiro: RoteiroVoz): Promise<ResultadoChamada>;
  encerrar(chamadaId: ChamadaId): Promise<void>;
  verificarAssinatura(req: RequisicaoCrua): boolean;
  traduzirWebhook(req: RequisicaoCrua): EventoChamada;
}
