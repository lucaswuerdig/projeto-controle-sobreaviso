import { describe, expect, it } from "vitest";
import { validarSubstituicao } from "@/lib/domain/substituicoes";
import type { TurnoLike } from "@/lib/domain/tipos";
import { dataBrt } from "./fixtures";

const turnoFds: TurnoLike = {
  id: "t-fds",
  jornadaId: "j-fds",
  duplaId: "d3",
  primarioId: "p-eichner",
  secundarioId: "p-denyson",
  inicio: dataBrt("2026-11-06T19:00:00"),
  fim: dataBrt("2026-11-09T07:00:00"),
};

const turnoSemana: TurnoLike = {
  id: "t-semana",
  jornadaId: "j-semana",
  duplaId: "d2",
  primarioId: "p-steve",
  secundarioId: "p-gustavo",
  inicio: dataBrt("2026-11-07T10:00:00"),
  fim: dataBrt("2026-11-07T18:00:00"), // sintético, sobrepõe o fim de semana
};

describe("T12 — V2: pessoa em dois turnos sobrepostos", () => {
  it("bloqueia com 409 quando quem entra já está escalado em turno sobreposto", () => {
    const erro = validarSubstituicao(
      {
        turnoId: "t-fds",
        papel: "PRIMARIO",
        pessoaSaiuId: "p-eichner",
        pessoaEntrouId: "p-steve", // titular do turno sobreposto
        inicio: dataBrt("2026-11-07T08:00:00"),
        fim: dataBrt("2026-11-07T20:00:00"),
      },
      turnoFds,
      [],
      [turnoSemana],
      []
    );
    expect(erro).toEqual({ erro: "pessoa_ja_escalada", status: 409, turnoConflitanteId: "t-semana" });
  });

  it("permite quando não há sobreposição", () => {
    const erro = validarSubstituicao(
      {
        turnoId: "t-fds",
        papel: "PRIMARIO",
        pessoaSaiuId: "p-eichner",
        pessoaEntrouId: "p-steve",
        inicio: dataBrt("2026-11-08T00:00:00"), // domingo — turno da semana já acabou
        fim: dataBrt("2026-11-08T12:00:00"),
      },
      turnoFds,
      [],
      [turnoSemana],
      []
    );
    expect(erro).toBeNull();
  });
});

describe("V3 — substituição contida no intervalo do turno", () => {
  it("recusa com 422 quando o intervalo extrapola o turno", () => {
    const erro = validarSubstituicao(
      {
        turnoId: "t-fds",
        papel: "PRIMARIO",
        pessoaSaiuId: "p-eichner",
        pessoaEntrouId: "p-carlos",
        inicio: dataBrt("2026-11-06T10:00:00"), // antes do início do turno
        fim: dataBrt("2026-11-07T10:00:00"),
      },
      turnoFds,
      [],
      [],
      []
    );
    expect(erro).toEqual({ erro: "fora_do_intervalo_do_turno", status: 422 });
  });
});

describe("V4 — substituições do mesmo papel não podem se sobrepor", () => {
  it("recusa com 409", () => {
    const existente = {
      id: "s1",
      turnoId: "t-fds",
      papel: "PRIMARIO" as const,
      pessoaSaiuId: "p-eichner",
      pessoaEntrouId: "p-carlos",
      inicio: dataBrt("2026-11-07T00:00:00"),
      fim: dataBrt("2026-11-07T12:00:00"),
    };
    const erro = validarSubstituicao(
      {
        turnoId: "t-fds",
        papel: "PRIMARIO",
        pessoaSaiuId: "p-eichner",
        pessoaEntrouId: "p-rafael",
        inicio: dataBrt("2026-11-07T06:00:00"),
        fim: dataBrt("2026-11-07T18:00:00"),
      },
      turnoFds,
      [existente],
      [],
      []
    );
    expect(erro).toEqual({ erro: "substituicoes_sobrepostas", status: 409 });

    // papel diferente no mesmo intervalo é permitido
    const ok = validarSubstituicao(
      {
        turnoId: "t-fds",
        papel: "SECUNDARIO",
        pessoaSaiuId: "p-denyson",
        pessoaEntrouId: "p-rafael",
        inicio: dataBrt("2026-11-07T06:00:00"),
        fim: dataBrt("2026-11-07T18:00:00"),
      },
      turnoFds,
      [existente],
      [],
      []
    );
    expect(ok).toBeNull();
  });
});

describe("quem sai precisa estar efetivamente escalado", () => {
  it("recusa com 422 quando pessoaSaiu não é o titular efetivo", () => {
    const erro = validarSubstituicao(
      {
        turnoId: "t-fds",
        papel: "PRIMARIO",
        pessoaSaiuId: "p-denyson", // é o secundário, não o primário
        pessoaEntrouId: "p-carlos",
        inicio: dataBrt("2026-11-07T00:00:00"),
        fim: dataBrt("2026-11-07T12:00:00"),
      },
      turnoFds,
      [],
      [],
      []
    );
    expect(erro).toEqual({ erro: "pessoa_nao_escalada", status: 422 });
  });
});
