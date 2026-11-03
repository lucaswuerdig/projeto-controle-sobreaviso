// Tipos puros do domínio. Nenhuma dependência de Prisma ou I/O.

export type PapelTurno = "PRIMARIO" | "SECUNDARIO";

export interface JornadaInfo {
  id: string;
  nome: string;
  timezone: string;
  handoffDiaSemana: number; // 0=domingo … 6=sábado
  handoffHora: string; // "HH:mm"
}

export interface RegraInfo {
  diasSemana: number[]; // 0=domingo … 6=sábado
  horaInicio: string; // "HH:mm"
  horaFim: string; // "HH:mm" — "23:59" fecha o dia
}

export interface DuplaInfo {
  id: string;
  ordem: number;
  primarioId: string;
  secundarioId: string;
}

export interface Intervalo {
  inicio: Date;
  fim: Date;
}

export interface TurnoLike extends Intervalo {
  id?: string;
  jornadaId: string;
  duplaId: string;
  primarioId: string;
  secundarioId: string;
}

export interface TurnoGerado extends TurnoLike {
  cicloId: string;
}

export interface SubstituicaoLike extends Intervalo {
  id?: string;
  turnoId: string;
  papel: PapelTurno;
  pessoaSaiuId: string;
  pessoaEntrouId: string;
}

export interface FeriadoInfo {
  data: string; // "yyyy-MM-dd"
  estendeTurnoAnterior: boolean;
}

export interface AcionamentoLike {
  pessoaId: string | null;
  abertoEm: Date;
  encerradoEm: Date | null;
}

export interface ConflitoTurno {
  turnoExistenteId: string | undefined;
  inicio: string;
  fim: string;
}

export interface AvisoColisao {
  duplaId: string;
  jornadaA: string;
  jornadaB: string;
  inicioA: string;
  inicioB: string;
  mensagem: string;
}
