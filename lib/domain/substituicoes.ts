import type { PapelTurno, SubstituicaoLike, TurnoLike } from "./tipos";
import { pessoaEfetiva } from "./cobertura";
import { sobrepoe } from "./util";

export interface NovaSubstituicao {
  turnoId: string;
  papel: PapelTurno;
  pessoaSaiuId: string;
  pessoaEntrouId: string;
  inicio: Date;
  fim: Date;
}

export type ErroValidacao =
  | { erro: "fora_do_intervalo_do_turno"; status: 422 }
  | { erro: "intervalo_invalido"; status: 422 }
  | { erro: "pessoa_nao_escalada"; status: 422 }
  | { erro: "mesma_pessoa"; status: 422 }
  | { erro: "substituicoes_sobrepostas"; status: 409 }
  | { erro: "pessoa_ja_escalada"; status: 409; turnoConflitanteId?: string };

/**
 * Valida uma substituição — função pura. `turnosDaPessoaEntrou` são os turnos
 * (com substituições) em que a pessoa que entra já está efetivamente escalada.
 *
 * V2: pessoa não pode estar em dois turnos sobrepostos, nem via substituição.
 * V3: substituição contida no intervalo do turno.
 * V4: duas substituições do mesmo papel no mesmo turno não podem se sobrepor.
 */
export function validarSubstituicao(
  nova: NovaSubstituicao,
  turno: TurnoLike,
  substituicoesDoTurno: SubstituicaoLike[],
  outrosTurnos: TurnoLike[],
  substituicoesOutrosTurnos: SubstituicaoLike[]
): ErroValidacao | null {
  if (nova.inicio >= nova.fim) return { erro: "intervalo_invalido", status: 422 };

  // V3 — contida no turno
  if (nova.inicio < turno.inicio || nova.fim > turno.fim) {
    return { erro: "fora_do_intervalo_do_turno", status: 422 };
  }

  if (nova.pessoaSaiuId === nova.pessoaEntrouId) return { erro: "mesma_pessoa", status: 422 };

  // V4 — sem sobreposição no mesmo papel
  for (const sub of substituicoesDoTurno) {
    if (sub.papel !== nova.papel) continue;
    if (sobrepoe(sub, nova)) return { erro: "substituicoes_sobrepostas", status: 409 };
  }

  // Quem sai precisa ser quem está efetivamente escalado naquele papel e intervalo.
  // Como V4 garante que nenhuma substituição do mesmo papel sobrepõe o intervalo,
  // a pessoa efetiva é constante nele.
  const efetiva = pessoaEfetiva(turno, substituicoesDoTurno, nova.papel, nova.inicio);
  if (efetiva !== nova.pessoaSaiuId) return { erro: "pessoa_nao_escalada", status: 422 };

  // V2 — quem entra não pode já estar escalado em OUTRO turno sobreposto
  // (titular ou via substituição ativa no período).
  for (const outro of outrosTurnos) {
    if (outro.id === turno.id) continue;
    const janela = {
      inicio: nova.inicio > outro.inicio ? nova.inicio : outro.inicio,
      fim: nova.fim < outro.fim ? nova.fim : outro.fim,
    };
    if (janela.inicio >= janela.fim) continue; // não sobrepõe
    const subsDoOutro = substituicoesOutrosTurnos.filter((s) => s.turnoId === outro.id);
    // escalada como titular e não substituída para fora durante toda a janela?
    for (const papel of ["PRIMARIO", "SECUNDARIO"] as const) {
      const titular = papel === "PRIMARIO" ? outro.primarioId : outro.secundarioId;
      const entraViaSub = subsDoOutro.some(
        (s) => s.papel === papel && s.pessoaEntrouId === nova.pessoaEntrouId && sobrepoe(s, janela)
      );
      const saiViaSubNaJanelaInteira = subsDoOutro.some(
        (s) =>
          s.papel === papel &&
          s.pessoaSaiuId === nova.pessoaEntrouId &&
          s.inicio <= janela.inicio &&
          s.fim >= janela.fim
      );
      const escalada =
        entraViaSub || (titular === nova.pessoaEntrouId && !saiViaSubNaJanelaInteira);
      if (escalada) {
        return { erro: "pessoa_ja_escalada", status: 409, turnoConflitanteId: outro.id };
      }
    }
  }

  return null;
}
