// Porta de persistência do escalonamento. O serviço depende desta
// interface; em produção entra a implementação Prisma, em teste uma
// implementação em memória — é o que permite rodar T2–T14 sem rede.

export type SeveridadeAc = "P0" | "P1" | "P2" | "P3";
export type StatusAc = "ABERTO" | "RECONHECIDO" | "ENCERRADO" | "NAO_ATENDIDO";
export type Canal = "VOZ" | "SMS" | "WHATSAPP" | "PUSH" | "SLACK";
export type StatusTentativa =
  | "ENVIANDO"
  | "ENTREGUE"
  | "ATENDIDA"
  | "NAO_ATENDIDA"
  | "OCUPADO"
  | "CAIXA_POSTAL"
  | "FALHOU";
export type TipoEvento =
  | "CRIADO"
  | "NOTIFICADO"
  | "ACK"
  | "ESCALADO"
  | "ENCERRADO"
  | "REABERTO"
  | "ESGOTADO"
  | "FALHA_NOTIFICACAO";

export interface PessoaRef {
  id: string;
  nome: string;
  email: string;
  telefone: string | null;
  podeAcionar: boolean;
}

export interface NivelInfo {
  ordem: number;
  alvoTipo: "PRIMARIO" | "SECUNDARIO" | "PESSOA" | "CANAL_SLACK";
  alvoPessoaId: string | null;
  alvoCanal: string | null;
  canais: Canal[];
  esperaMinutos: number;
  tentativasVoz: number;
}

export interface PoliticaInfo {
  id: string;
  nome: string;
  severidades: SeveridadeAc[];
  jornadaId: string | null;
  repeticoes: number;
  niveis: NivelInfo[]; // ordenados por `ordem`
}

export interface AcionamentoReg {
  id: string;
  status: StatusAc;
  origem: "MANUAL" | "API" | "SLACK";
  severidade: SeveridadeAc;
  titulo: string;
  descricao: string | null;
  turnoId: string | null;
  abertoEm: Date;
  abertoPorEmail: string | null;
  abertoPorId: string | null;
  reconhecidoEm: Date | null;
  reconhecidoPorId: string | null;
  encerradoEm: Date | null;
  pessoaId: string | null;
  clienteAfetado: string | null;
  contexto: string | null;
  alcance: "UM" | "VARIOS" | "TODOS" | "DESCONHECIDO" | null;
  perdaFinanceira: "SIM" | "NAO" | "DESCONHECIDO" | null;
  comoReproduzir: string | null;
  jaTentou: string | null;
  desdeQuando: Date | null;
  dedupKey: string | null;
  politicaId: string | null;
  nivelAtual: number;
  repeticaoAtual: number;
  tentativaVozAtual: number;
  proximaEscalacaoEm: Date | null;
  slackChannelId: string | null;
  slackMessageTs: string | null;
}

export type NovoAcionamentoReg = Omit<
  AcionamentoReg,
  "id" | "reconhecidoEm" | "reconhecidoPorId" | "encerradoEm" | "pessoaId" | "slackChannelId" | "slackMessageTs"
>;

export interface TentativaReg {
  id: string;
  acionamentoId: string;
  nivel: number;
  pessoaId: string | null;
  canal: Canal;
  provider: string;
  providerMessageId: string | null;
  status: StatusTentativa;
  enviadoEm: Date;
  finalizadoEm: Date | null;
  erro: string | null;
}

export interface EventoReg {
  tipo: TipoEvento;
  pessoaId?: string | null;
  nivel?: number | null;
  canal?: string | null;
  ocorridoEm: Date;
  payload?: Record<string, unknown>;
}

export interface CoberturaAtual {
  turnoId: string;
  jornadaId: string;
  primarioId: string;
  secundarioId: string;
}

export interface EscalonamentoRepo {
  criar(dados: NovoAcionamentoReg): Promise<AcionamentoReg>;
  buscar(id: string): Promise<AcionamentoReg | null>;
  /** Acionamento com o mesmo dedupKey aberto a partir de `desde`. */
  buscarPorDedup(dedupKey: string, desde: Date): Promise<AcionamentoReg | null>;
  atualizar(id: string, patch: Partial<AcionamentoReg>): Promise<AcionamentoReg>;
  /**
   * Ack atômico (B2/T7): aplica a transição para RECONHECIDO somente se o
   * status ainda for ABERTO ou NAO_ATENDIDO. Quando outro ack venceu a
   * corrida, devolve aplicado=false com o estado vigente.
   */
  ackAtomico(id: string, pessoaId: string, quando: Date): Promise<{ aplicado: boolean; acionamento: AcionamentoReg }>;
  /**
   * Reivindica acionamentos ABERTOS com proximaEscalacaoEm <= agora, de
   * forma que duas execuções concorrentes nunca recebam o mesmo registro
   * (T14). A implementação Prisma usa SELECT ... FOR UPDATE SKIP LOCKED;
   * o claim empurra proximaEscalacaoEm para `lease` até o processamento
   * gravar o valor definitivo.
   */
  claimVencidos(agora: Date, lease: Date): Promise<AcionamentoReg[]>;
  politica(id: string): Promise<PoliticaInfo | null>;
  /** Política ativa para a severidade; prefere a da jornada, senão a geral. */
  politicaPara(severidade: SeveridadeAc, jornadaId: string | null): Promise<PoliticaInfo | null>;
  /** Cobertura vigente no instante, já com substituições aplicadas. */
  coberturaEm(instante: Date): Promise<CoberturaAtual | null>;
  /** Primário/secundário efetivos de um turno num instante (substituições aplicadas). */
  efetivosDoTurno(turnoId: string, instante: Date): Promise<{ primarioId: string; secundarioId: string } | null>;
  pessoa(id: string): Promise<PessoaRef | null>;
  pessoaPorEmail(email: string): Promise<PessoaRef | null>;
  mesFechado(instante: Date): Promise<boolean>;
  registrarEvento(acionamentoId: string, evento: EventoReg): Promise<void>;
  eventos(acionamentoId: string): Promise<EventoReg[]>;
  registrarTentativa(t: Omit<TentativaReg, "id">): Promise<TentativaReg>;
  atualizarTentativa(id: string, patch: Partial<TentativaReg>): Promise<void>;
  tentativaPorChamada(provider: string, chamadaId: string): Promise<TentativaReg | null>;
  /** true quando é a primeira vez que a chave aparece (dedupe de webhooks, B10). */
  idempotente(provider: string, chave: string): Promise<boolean>;
}
