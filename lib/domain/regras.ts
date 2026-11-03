import { DateTime } from "luxon";
import type { Intervalo, RegraInfo } from "./tipos";
import { horaNoDia } from "./util";

/**
 * Converte o weekday do Luxon (1=segunda … 7=domingo) para a convenção
 * do PRD (0=domingo … 6=sábado).
 */
export function diaSemanaDom0(dt: DateTime): number {
  return dt.weekday % 7;
}

interface IntervaloDT {
  inicio: DateTime;
  fim: DateTime;
}

/**
 * Expande as regras de cobertura dentro da semana [inicioSemana, inicioSemana + 7d),
 * no timezone de `inicioSemana`, e une blocos contíguos.
 *
 * "23:59" como horaFim é tratado como o fim do dia: vira 00:00 do dia seguinte,
 * de modo que "23:59" seguido de "00:00" conte como contínuo.
 *
 * Devolve intervalos em UTC (Date), um por bloco CONTÍNUO de cobertura.
 */
export function expandirSemana(regras: RegraInfo[], inicioSemana: DateTime): Intervalo[] {
  const fimSemana = inicioSemana.plus({ days: 7 });
  const brutos: IntervaloDT[] = [];

  // A semana pode tocar até 8 dias de calendário.
  for (let d = 0; d <= 7; d++) {
    const dia = inicioSemana.startOf("day").plus({ days: d });
    const dow = diaSemanaDom0(dia);
    for (const regra of regras) {
      if (!regra.diasSemana.includes(dow)) continue;
      const inicio = horaNoDia(dia, regra.horaInicio);
      const fim =
        regra.horaFim === "23:59" || regra.horaFim === "24:00"
          ? dia.startOf("day").plus({ days: 1 })
          : horaNoDia(dia, regra.horaFim);
      if (fim <= inicio) continue; // regra inválida é ignorada aqui; a validação V6 bloqueia na entrada
      if (inicio < inicioSemana || inicio >= fimSemana) continue;
      brutos.push({ inicio, fim });
    }
  }

  brutos.sort((a, b) => a.inicio.toMillis() - b.inicio.toMillis());

  const unidos: IntervaloDT[] = [];
  for (const atual of brutos) {
    const ultimo = unidos[unidos.length - 1];
    if (ultimo && atual.inicio <= ultimo.fim) {
      // contíguo (ou sobreposto) → une num único bloco
      if (atual.fim > ultimo.fim) ultimo.fim = atual.fim;
    } else {
      unidos.push({ inicio: atual.inicio, fim: atual.fim });
    }
  }

  return unidos.map((i) => ({ inicio: i.inicio.toJSDate(), fim: i.fim.toJSDate() }));
}

/** Total de horas de cobertura de um ciclo (uma semana) a partir das regras. */
export function horasPorCiclo(regras: RegraInfo[], timezone: string): number {
  // Usa uma semana de referência fixa (sem DST no Brasil, qualquer uma serve).
  const ref = DateTime.fromISO("2026-01-05T00:00:00", { zone: timezone }); // uma segunda-feira
  const blocos = expandirSemana(regras, ref);
  return blocos.reduce((acc, b) => acc + (b.fim.getTime() - b.inicio.getTime()) / 3_600_000, 0);
}
