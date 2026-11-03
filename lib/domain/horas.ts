import type { AcionamentoLike, SubstituicaoLike, TurnoLike } from "./tipos";
import { duracaoHoras, intersecao, intervaloDoMes, round2 } from "./util";

export interface HorasPessoa {
  horasEspera: number;
  horasAcionado: number;
}

/**
 * Horas de uma pessoa num mês — função pura.
 *
 * horasEspera = Σ turnos em que é primário ou secundário (snapshot)
 *             − Σ períodos substituídos para fora (ela saiu)
 *             + Σ períodos substituídos para dentro (ela entrou)
 *
 * Tudo recortado nas bordas do mês (timezone dado): um turno que atravessa a
 * virada contribui apenas com a parte dentro do mês.
 *
 * horasAcionado = Σ (encerradoEm − abertoEm) dos acionamentos atribuídos à
 * pessoa, também recortado nas bordas do mês.
 *
 * REGRA INEGOCIÁVEL: os dois campos são separados e nunca somados num total único.
 */
export function horasPessoaMes(
  pessoaId: string,
  mes: string,
  timezone: string,
  turnos: TurnoLike[],
  substituicoes: SubstituicaoLike[],
  acionamentos: AcionamentoLike[]
): HorasPessoa {
  const bounds = intervaloDoMes(mes, timezone);

  let espera = 0;
  for (const turno of turnos) {
    const papeis = [turno.primarioId, turno.secundarioId].filter((p) => p === pessoaId).length;
    if (papeis === 0) continue;
    const clip = intersecao(turno, bounds);
    if (clip) espera += duracaoHoras(clip) * papeis;
  }

  for (const sub of substituicoes) {
    const clip = intersecao(sub, bounds);
    if (!clip) continue;
    if (sub.pessoaSaiuId === pessoaId) espera -= duracaoHoras(clip);
    if (sub.pessoaEntrouId === pessoaId) espera += duracaoHoras(clip);
  }

  let acionado = 0;
  for (const ac of acionamentos) {
    if (ac.pessoaId !== pessoaId || !ac.encerradoEm) continue;
    const clip = intersecao({ inicio: ac.abertoEm, fim: ac.encerradoEm }, bounds);
    if (clip) acionado += duracaoHoras(clip);
  }

  return { horasEspera: round2(espera), horasAcionado: round2(acionado) };
}

/** Quantidade de turnos (recortados) em que a pessoa aparece no mês. */
export function turnosPessoaMes(
  pessoaId: string,
  mes: string,
  timezone: string,
  turnos: TurnoLike[]
): number {
  const bounds = intervaloDoMes(mes, timezone);
  return turnos.filter(
    (t) => (t.primarioId === pessoaId || t.secundarioId === pessoaId) && intersecao(t, bounds)
  ).length;
}
