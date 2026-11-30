// Validação do corpo de abertura de chamado — compartilhada entre o
// formulário (POST /api/acionamentos) e o ingest do monitoramento.

export const SEVERIDADES = ["P0", "P1", "P2", "P3"] as const;
export const ALCANCES = ["UM", "VARIOS", "TODOS", "DESCONHECIDO"] as const;
export const PERDAS = ["SIM", "NAO", "DESCONHECIDO"] as const;

export type SeveridadeStr = (typeof SEVERIDADES)[number];
export type AlcanceStr = (typeof ALCANCES)[number];
export type PerdaStr = (typeof PERDAS)[number];

export interface CorpoAbertura {
  severidade?: string;
  titulo?: string;
  descricao?: string;
  desdeQuando?: string;
  clienteAfetado?: string;
  contexto?: string;
  alcance?: string;
  perdaFinanceira?: string;
  comoReproduzir?: string;
  jaTentou?: string;
  dedupKey?: string;
}

export interface AberturaValidada {
  severidade: SeveridadeStr;
  titulo: string;
  descricao: string;
  desdeQuando?: string;
  clienteAfetado?: string;
  contexto?: string;
  alcance?: AlcanceStr;
  perdaFinanceira?: PerdaStr;
  comoReproduzir?: string;
  jaTentou?: string;
  dedupKey?: string;
}

export function validarAbertura(
  body: CorpoAbertura | null
): { ok: true; dados: AberturaValidada } | { ok: false; erro: string } {
  if (!body?.severidade || !body.titulo || !body.descricao) {
    return { ok: false, erro: "campos_obrigatorios" };
  }
  if (!SEVERIDADES.includes(body.severidade as SeveridadeStr)) {
    return { ok: false, erro: "severidade_invalida" };
  }
  if (body.titulo.length > 120) return { ok: false, erro: "titulo_longo" };
  if (body.alcance && !ALCANCES.includes(body.alcance as AlcanceStr)) {
    return { ok: false, erro: "alcance_invalido" };
  }
  if (body.perdaFinanceira && !PERDAS.includes(body.perdaFinanceira as PerdaStr)) {
    return { ok: false, erro: "perda_financeira_invalida" };
  }
  return { ok: true, dados: body as AberturaValidada };
}
