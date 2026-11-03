import type { Intervalo } from "./tipos";
import { mesesTocados } from "./util";

export interface FechamentoInfo {
  mes: string; // "yyyy-MM"
  status: "ABERTO" | "FECHADO";
}

/**
 * Um mês sem registro é considerado ABERTO.
 */
export function mesEstaFechado(mes: string, fechamentos: FechamentoInfo[]): boolean {
  return fechamentos.some((f) => f.mes === mes && f.status === "FECHADO");
}

/**
 * Uma escrita que TOQUE qualquer mês fechado é recusada (423).
 * Um turno que atravessa a virada tem a parte do mês fechado travada e a do
 * mês aberto livre — por isso a checagem é por mês tocado pelo intervalo.
 */
export function intervaloTocaMesFechado(
  intervalo: Intervalo,
  timezone: string,
  fechamentos: FechamentoInfo[]
): string | null {
  for (const mes of mesesTocados(intervalo, timezone)) {
    if (mesEstaFechado(mes, fechamentos)) return mes;
  }
  return null;
}
