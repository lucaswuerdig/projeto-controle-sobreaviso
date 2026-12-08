// VoiceProvider falso — usado nos testes (T2–T14) e em desenvolvimento
// local sem fornecedor. Registra as ligações em memória e expõe um formato
// de webhook próprio, para exercitar traduzirWebhook como qualquer adaptador.

import type { EventoChamada, RequisicaoCrua } from "@/lib/domain/ports/eventos";
import type { ResultadoChamada, RoteiroVoz, VoiceProvider } from "@/lib/domain/ports/voice";

export interface LigacaoFake {
  chamadaId: string;
  para: string;
  roteiro: RoteiroVoz;
}

export class FakeVoiceProvider implements VoiceProvider {
  readonly nome = "fake";
  ligacoes: LigacaoFake[] = [];
  encerradas: string[] = [];
  /** Quando true, simula provedor fora do ar (B9/T-infra). */
  foraDoAr = false;
  private seq = 0;

  async ligar(para: string, roteiro: RoteiroVoz): Promise<ResultadoChamada> {
    if (this.foraDoAr) return { chamadaId: "", status: "REJEITADA", erro: "provider_fora_do_ar" };
    const chamadaId = `fake-${++this.seq}`;
    this.ligacoes.push({ chamadaId, para, roteiro });
    return { chamadaId, status: "INICIADA" };
  }

  async encerrar(chamadaId: string): Promise<void> {
    this.encerradas.push(chamadaId);
  }

  verificarAssinatura(req: RequisicaoCrua): boolean {
    return req.headers["x-fake-signature"] === (process.env.FAKE_WEBHOOK_SECRET ?? "fake");
  }

  /**
   * Formato do webhook fake:
   * { "evento": "atendida|dtmf|nao_atendida|ocupado|caixa_postal|falhou|encerrada",
   *   "id": "...", "tecla"?: "1", "erro"?: "...", "duracao"?: 12 }
   */
  traduzirWebhook(req: RequisicaoCrua): EventoChamada {
    const corpo = JSON.parse(req.corpo) as {
      evento: string;
      id: string;
      tecla?: string;
      erro?: string;
      duracao?: number;
    };
    const chamadaId = corpo.id;
    switch (corpo.evento) {
      case "atendida":
        return { tipo: "ATENDIDA", chamadaId };
      case "dtmf":
        return { tipo: "DTMF", chamadaId, tecla: corpo.tecla ?? "" };
      case "nao_atendida":
        return { tipo: "NAO_ATENDIDA", chamadaId };
      case "ocupado":
        return { tipo: "OCUPADO", chamadaId };
      case "caixa_postal":
        return { tipo: "CAIXA_POSTAL", chamadaId };
      case "falhou":
        return { tipo: "FALHOU", chamadaId, erro: corpo.erro ?? "desconhecido" };
      case "encerrada":
        return { tipo: "ENCERRADA", chamadaId, duracaoSeg: corpo.duracao ?? 0 };
      default:
        throw new Error(`evento fake desconhecido: ${corpo.evento}`);
    }
  }

  /** A última ligação feita — açúcar para os testes. */
  ultima(): LigacaoFake | undefined {
    return this.ligacoes[this.ligacoes.length - 1];
  }
}
