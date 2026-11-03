// Formatação de apresentação — pt-BR, vírgula decimal na UI.

import { DateTime } from "luxon";

export const TZ_UI = "America/Sao_Paulo";

/** Horas no formato "76,5 h" (vírgula decimal). */
export function fmtHoras(horas: number): string {
  const arredondado = Math.round(horas * 100) / 100;
  const texto = Number.isInteger(arredondado)
    ? String(arredondado)
    : String(arredondado).replace(".", ",");
  return `${texto} h`;
}

/** "dd/MM", com ano quando sai do mês corrente. */
export function fmtData(iso: string, referencia?: DateTime): string {
  const d = DateTime.fromISO(iso, { zone: TZ_UI });
  const ref = referencia ?? DateTime.now().setZone(TZ_UI);
  return d.hasSame(ref, "month") ? d.toFormat("dd/MM") : d.toFormat("dd/MM/yyyy");
}

export function fmtDataHora(iso: string): string {
  return DateTime.fromISO(iso, { zone: TZ_UI }).toFormat("dd/MM/yyyy HH:mm");
}

export function fmtHora(iso: string): string {
  return DateTime.fromISO(iso, { zone: TZ_UI }).toFormat("HH:mm");
}

const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/** "2026-12" → "dezembro de 2026" */
export function nomeDoMes(mes: string): string {
  const [ano, m] = mes.split("-").map(Number);
  return `${MESES[m - 1]} de ${ano}`;
}

export function mesAtual(): string {
  return DateTime.now().setZone(TZ_UI).toFormat("yyyy-MM");
}

export function somarMes(mes: string, delta: number): string {
  return DateTime.fromFormat(mes, "yyyy-MM", { zone: TZ_UI })
    .plus({ months: delta })
    .toFormat("yyyy-MM");
}
