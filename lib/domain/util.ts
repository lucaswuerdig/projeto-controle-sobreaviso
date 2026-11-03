import { DateTime } from "luxon";
import type { Intervalo } from "./tipos";

export function parseHora(hora: string): { hour: number; minute: number } {
  const [h, m] = hora.split(":").map(Number);
  return { hour: h, minute: m };
}

/** Converte "HH:mm" aplicado a um dia (DateTime no timezone certo). */
export function horaNoDia(dia: DateTime, hora: string): DateTime {
  const { hour, minute } = parseHora(hora);
  return dia.startOf("day").set({ hour, minute });
}

/** Interseção de dois intervalos; null quando não há sobreposição. */
export function intersecao(a: Intervalo, b: Intervalo): Intervalo | null {
  const inicio = a.inicio > b.inicio ? a.inicio : b.inicio;
  const fim = a.fim < b.fim ? a.fim : b.fim;
  if (inicio >= fim) return null;
  return { inicio, fim };
}

export function sobrepoe(a: Intervalo, b: Intervalo): boolean {
  return a.inicio < b.fim && b.inicio < a.fim;
}

export function duracaoHoras(i: Intervalo): number {
  return (i.fim.getTime() - i.inicio.getTime()) / 3_600_000;
}

/** Limites do mês "yyyy-MM" no timezone dado, em UTC. */
export function intervaloDoMes(mes: string, timezone: string): Intervalo {
  const inicio = DateTime.fromFormat(mes, "yyyy-MM", { zone: timezone }).startOf("month");
  if (!inicio.isValid) throw new Error(`mês inválido: ${mes}`);
  const fim = inicio.plus({ months: 1 });
  return { inicio: inicio.toJSDate(), fim: fim.toJSDate() };
}

/** Meses ("yyyy-MM") tocados por um intervalo, no timezone dado. */
export function mesesTocados(i: Intervalo, timezone: string): string[] {
  const meses: string[] = [];
  let cursor = DateTime.fromJSDate(i.inicio, { zone: timezone }).startOf("month");
  const fim = DateTime.fromJSDate(i.fim, { zone: timezone });
  // fim é exclusivo: um intervalo que termina exatamente na virada não toca o mês seguinte
  while (cursor < fim) {
    meses.push(cursor.toFormat("yyyy-MM"));
    cursor = cursor.plus({ months: 1 });
  }
  if (meses.length === 0) meses.push(DateTime.fromJSDate(i.inicio, { zone: timezone }).toFormat("yyyy-MM"));
  return meses;
}

export function formatHorasDecimal(horas: number): string {
  return horas.toFixed(2);
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
