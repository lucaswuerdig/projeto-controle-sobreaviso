import { describe, expect, it } from "vitest";
import { gerarTurnosDoMes } from "@/lib/domain/geracao";
import { resolverCobertura } from "@/lib/domain/cobertura";
import type { SubstituicaoLike, TurnoLike } from "@/lib/domain/tipos";
import { dataBrt, duplas, jornadaFds, jornadaSemana, regrasFds, regrasSemana } from "./fixtures";

function turnosDeNovembro(): TurnoLike[] {
  const fds = gerarTurnosDoMes({
    jornada: jornadaFds,
    regras: regrasFds,
    offset: 2,
    mes: "2026-11",
    duplas,
    ultimoTurno: null,
    feriados: [],
  });
  const semana = gerarTurnosDoMes({
    jornada: jornadaSemana,
    regras: regrasSemana,
    offset: 0,
    mes: "2026-11",
    duplas,
    ultimoTurno: null,
    feriados: [],
  });
  return [...fds, ...semana].map((t, i) => ({ ...t, id: `t${i}` }));
}

describe("T6 — plantao/agora em janela coberta", () => {
  it("devolve a dupla correta", () => {
    const turnos = turnosDeNovembro();
    // sábado 07/11 15:00 → fim de semana do handoff de 06/11, dupla d3 (offset 2)
    const cobertura = resolverCobertura(dataBrt("2026-11-07T15:00:00"), turnos, []);
    expect(cobertura).not.toBeNull();
    expect(cobertura!.primarioId).toBe("p-eichner");
    expect(cobertura!.secundarioId).toBe("p-denyson");
  });
});

describe("T7 — plantao/agora às 03:00 de uma quarta", () => {
  it("devolve cobertura null explicitamente — a janela descoberta é decisão do negócio", () => {
    const turnos = turnosDeNovembro();
    const cobertura = resolverCobertura(dataBrt("2026-11-04T03:00:00"), turnos, []);
    expect(cobertura).toBeNull();
  });
});

describe("T8 — plantao/agora com substituição ativa", () => {
  it("devolve quem entrou, não quem saiu", () => {
    const turnos = turnosDeNovembro();
    const turnoFds = turnos.find((t) => t.jornadaId === "j-fds")!;
    const sub: SubstituicaoLike = {
      id: "s1",
      turnoId: turnoFds.id!,
      papel: "PRIMARIO",
      pessoaSaiuId: turnoFds.primarioId,
      pessoaEntrouId: "p-carlos",
      inicio: dataBrt("2026-11-07T00:00:00"),
      fim: dataBrt("2026-11-07T12:00:00"),
    };
    const dentro = resolverCobertura(dataBrt("2026-11-07T08:00:00"), turnos, [sub]);
    expect(dentro!.primarioId).toBe("p-carlos");
    expect(dentro!.secundarioId).toBe(turnoFds.secundarioId);

    // fora do intervalo da substituição, volta o titular
    const fora = resolverCobertura(dataBrt("2026-11-07T15:00:00"), turnos, [sub]);
    expect(fora!.primarioId).toBe(turnoFds.primarioId);
  });
});
