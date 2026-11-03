import type { SubstituicaoLike, TurnoLike } from "./tipos";

export interface CoberturaResolvida {
  primarioId: string;
  secundarioId: string;
  turno: TurnoLike;
}

/**
 * Quem está de sobreaviso num instante: turno + substituições aplicadas,
 * resolvido em tempo de leitura.
 *
 * Quando nenhum turno cobre o instante, devolve null EXPLICITAMENTE.
 * Nunca devolve o turno mais próximo — janela descoberta é decisão do negócio.
 */
export function resolverCobertura(
  instante: Date,
  turnos: TurnoLike[],
  substituicoes: SubstituicaoLike[]
): CoberturaResolvida | null {
  const t = instante.getTime();
  const turno = turnos.find((tu) => tu.inicio.getTime() <= t && t < tu.fim.getTime());
  if (!turno) return null;

  let primarioId = turno.primarioId;
  let secundarioId = turno.secundarioId;

  for (const sub of substituicoes) {
    if (sub.turnoId !== turno.id) continue;
    if (!(sub.inicio.getTime() <= t && t < sub.fim.getTime())) continue;
    if (sub.papel === "PRIMARIO") primarioId = sub.pessoaEntrouId;
    else secundarioId = sub.pessoaEntrouId;
  }

  return { primarioId, secundarioId, turno };
}

/**
 * Pessoa efetiva num papel de um turno, num instante, considerando substituições.
 */
export function pessoaEfetiva(
  turno: TurnoLike,
  substituicoes: SubstituicaoLike[],
  papel: "PRIMARIO" | "SECUNDARIO",
  instante: Date
): string {
  const t = instante.getTime();
  let pessoa = papel === "PRIMARIO" ? turno.primarioId : turno.secundarioId;
  for (const sub of substituicoes) {
    if (sub.turnoId !== turno.id || sub.papel !== papel) continue;
    if (sub.inicio.getTime() <= t && t < sub.fim.getTime()) pessoa = sub.pessoaEntrouId;
  }
  return pessoa;
}
