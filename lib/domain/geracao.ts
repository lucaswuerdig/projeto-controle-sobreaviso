import { DateTime } from "luxon";
import type {
  AvisoColisao,
  ConflitoTurno,
  DuplaInfo,
  FeriadoInfo,
  Intervalo,
  JornadaInfo,
  RegraInfo,
  TurnoGerado,
  TurnoLike,
} from "./tipos";
import { diaSemanaDom0, expandirSemana } from "./regras";
import { horaNoDia, sobrepoe } from "./util";

/**
 * Handoffs cujo horário cai dentro do mês do calendário ("yyyy-MM"),
 * no timezone da jornada. Um turno pertence ao mês em que COMEÇA.
 */
export function handoffsDoMes(jornada: JornadaInfo, mes: string): DateTime[] {
  const inicioMes = DateTime.fromFormat(mes, "yyyy-MM", { zone: jornada.timezone }).startOf("month");
  if (!inicioMes.isValid) throw new Error(`mês inválido: ${mes}`);
  const fimMes = inicioMes.plus({ months: 1 });

  const handoffs: DateTime[] = [];
  let dia = inicioMes.startOf("day");
  while (dia < fimMes) {
    if (diaSemanaDom0(dia) === jornada.handoffDiaSemana) {
      const h = horaNoDia(dia, jornada.handoffHora);
      if (h >= inicioMes && h < fimMes) handoffs.push(h);
    }
    dia = dia.plus({ days: 1 });
  }
  return handoffs;
}

/**
 * Posição lógica do rodízio para o PRÓXIMO handoff, derivada do último turno
 * já gravado da jornada. O ponteiro é persistente e atravessa meses.
 *
 * A dupla de um handoff é escolhida por (posicao + i + offset) % n; portanto,
 * a posição lógica do último turno é (índiceDaDupla − offset) mod n, e a
 * próxima posição é essa + 1.
 */
export function posicaoInicialRodizio(
  ultimoTurno: { duplaId: string } | null,
  duplas: DuplaInfo[],
  offset: number
): number {
  if (!ultimoTurno || duplas.length === 0) return 0;
  const idx = duplas.findIndex((d) => d.id === ultimoTurno.duplaId);
  if (idx < 0) return 0; // a dupla saiu do rodízio; recomeça do zero
  const n = duplas.length;
  const posUltimo = (((idx - offset) % n) + n) % n;
  return (posUltimo + 1) % n;
}

export interface ParametrosGeracao {
  jornada: JornadaInfo;
  regras: RegraInfo[];
  duplas: DuplaInfo[]; // ativas, ordenadas por `ordem`
  offset: number;
  ultimoTurno: { duplaId: string } | null;
  mes: string; // "yyyy-MM"
  feriados: FeriadoInfo[];
}

/**
 * Gera os turnos do mês do calendário — função PURA, sem I/O.
 *
 * 1. Calcula os handoffs do mês no timezone da jornada.
 * 2. Continua o rodízio de onde o último turno parou (nunca reinicia).
 * 3. Expande as regras na semana de cada handoff e une blocos contíguos:
 *    cada bloco contínuo vira UM turno.
 * 4. Aplica extensão por feriado (estendeTurnoAnterior).
 */
export function gerarTurnosDoMes(p: ParametrosGeracao): TurnoGerado[] {
  if (p.duplas.length === 0) throw new Error("sem_duplas_ativas");
  const handoffs = handoffsDoMes(p.jornada, p.mes);
  const posicao = posicaoInicialRodizio(p.ultimoTurno, p.duplas, p.offset);
  const n = p.duplas.length;
  const cicloId = `${p.jornada.id}:${p.mes}`;

  const turnos: TurnoGerado[] = [];
  handoffs.forEach((handoff, i) => {
    const dupla = p.duplas[(posicao + i + p.offset) % n];
    const blocos = expandirSemana(p.regras, handoff);
    for (const bloco of blocos) {
      const estendido = aplicarExtensaoFeriado(bloco, p.feriados, p.jornada.timezone);
      turnos.push({
        jornadaId: p.jornada.id,
        duplaId: dupla.id,
        primarioId: dupla.primarioId,
        secundarioId: dupla.secundarioId,
        inicio: estendido.inicio,
        fim: estendido.fim,
        cicloId,
      });
    }
  });
  return turnos;
}

/**
 * Se o turno termina em um dia marcado como feriado com estendeTurnoAnterior,
 * estende o fim até o mesmo horário do próximo dia que não seja feriado com extensão.
 */
export function aplicarExtensaoFeriado(
  turno: Intervalo,
  feriados: FeriadoInfo[],
  timezone: string
): Intervalo {
  const estende = new Set(feriados.filter((f) => f.estendeTurnoAnterior).map((f) => f.data));
  if (estende.size === 0) return turno;

  let fim = DateTime.fromJSDate(turno.fim, { zone: timezone });
  // Um fim exatamente à meia-noite pertence ao dia anterior (fim é exclusivo).
  const diaDoFim = (dt: DateTime) => dt.minus({ milliseconds: 1 }).toFormat("yyyy-MM-dd");

  let guard = 0;
  while (estende.has(diaDoFim(fim)) && guard < 30) {
    fim = fim.plus({ days: 1 });
    guard++;
  }
  if (guard === 0) return turno;
  return { inicio: turno.inicio, fim: fim.toJSDate() };
}

/**
 * Conflitos de sobreposição entre turnos novos e turnos existentes da MESMA jornada.
 * Usado para idempotência: qualquer conflito → 409 e nada é gravado.
 */
export function encontrarConflitos(novos: TurnoGerado[], existentes: TurnoLike[]): ConflitoTurno[] {
  const conflitos: ConflitoTurno[] = [];
  for (const novo of novos) {
    for (const ex of existentes) {
      if (ex.jornadaId !== novo.jornadaId) continue;
      if (sobrepoe(novo, ex)) {
        conflitos.push({
          turnoExistenteId: ex.id,
          inicio: ex.inicio.toISOString(),
          fim: ex.fim.toISOString(),
        });
      }
    }
  }
  return conflitos;
}

/**
 * Aviso (não bloqueia): mesma dupla em turnos de jornadas DIFERENTES a menos
 * de 24h de distância — o bug dos sete dias corridos.
 */
export function avisosColisaoEntreJornadas(
  novos: TurnoGerado[],
  outrasJornadas: TurnoLike[],
  nomesJornadas: Record<string, string> = {}
): AvisoColisao[] {
  const avisos: AvisoColisao[] = [];
  const LIMITE_MS = 24 * 3_600_000;
  for (const novo of novos) {
    for (const outro of outrasJornadas) {
      if (outro.jornadaId === novo.jornadaId) continue;
      if (outro.duplaId !== novo.duplaId) continue;
      const gap = Math.max(
        0,
        Math.max(novo.inicio.getTime() - outro.fim.getTime(), outro.inicio.getTime() - novo.fim.getTime())
      );
      const sobrepostos = sobrepoe(novo, outro);
      if (sobrepostos || gap < LIMITE_MS) {
        const nomeA = nomesJornadas[novo.jornadaId] ?? novo.jornadaId;
        const nomeB = nomesJornadas[outro.jornadaId] ?? outro.jornadaId;
        avisos.push({
          duplaId: novo.duplaId,
          jornadaA: novo.jornadaId,
          jornadaB: outro.jornadaId,
          inicioA: novo.inicio.toISOString(),
          inicioB: outro.inicio.toISOString(),
          mensagem: `A mesma dupla está escalada em "${nomeA}" e "${nomeB}" com menos de 24h de intervalo`,
        });
      }
    }
  }
  return avisos;
}
