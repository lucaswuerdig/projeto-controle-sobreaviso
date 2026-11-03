import { describe, expect, it } from "vitest";
import { gerarTurnosDoMes } from "@/lib/domain/geracao";
import { horasPessoaMes } from "@/lib/domain/horas";
import type { SubstituicaoLike, TurnoLike } from "@/lib/domain/tipos";
import { TZ, dataBrt, duplas, jornadaFds, jornadaSemana, regrasFds, regrasSemana } from "./fixtures";

function turnoFds60h(): TurnoLike {
  // sexta 06/11 19:00 → segunda 09/11 07:00 (60h), dupla d3
  return {
    id: "t-fds",
    jornadaId: "j-fds",
    duplaId: "d3",
    primarioId: "p-eichner",
    secundarioId: "p-denyson",
    inicio: dataBrt("2026-11-06T19:00:00"),
    fim: dataBrt("2026-11-09T07:00:00"),
  };
}

describe("T9 — substituição parcial", () => {
  it("turno de 60h com substituição de 12h: quem saiu perde 12h, quem entrou ganha 12h", () => {
    const turno = turnoFds60h();
    const sub: SubstituicaoLike = {
      id: "s1",
      turnoId: "t-fds",
      papel: "PRIMARIO",
      pessoaSaiuId: "p-eichner",
      pessoaEntrouId: "p-carlos",
      inicio: dataBrt("2026-11-07T00:00:00"),
      fim: dataBrt("2026-11-07T12:00:00"),
    };
    const saiu = horasPessoaMes("p-eichner", "2026-11", TZ, [turno], [sub], []);
    const entrou = horasPessoaMes("p-carlos", "2026-11", TZ, [turno], [sub], []);
    const secundario = horasPessoaMes("p-denyson", "2026-11", TZ, [turno], [sub], []);
    expect(saiu.horasEspera).toBe(48);
    expect(entrou.horasEspera).toBe(12);
    expect(secundario.horasEspera).toBe(60);
  });
});

describe("T10 — horas com turno atravessando o mês", () => {
  it("turno de 30/11 a 02/12 contribui proporcionalmente para cada mês", () => {
    const turno: TurnoLike = {
      id: "t-virada",
      jornadaId: "j-fds",
      duplaId: "d1",
      primarioId: "p-tonel",
      secundarioId: "p-raghi",
      inicio: dataBrt("2026-11-30T19:00:00"),
      fim: dataBrt("2026-12-02T07:00:00"), // 36h no total
    };
    const nov = horasPessoaMes("p-tonel", "2026-11", TZ, [turno], [], []);
    const dez = horasPessoaMes("p-tonel", "2026-12", TZ, [turno], [], []);
    expect(nov.horasEspera).toBe(5); // 30/11 19:00 → 01/12 00:00
    expect(dez.horasEspera).toBe(31); // 01/12 00:00 → 02/12 07:00
    expect(nov.horasEspera + dez.horasEspera).toBe(36);
  });
});

describe("T14 — soma de horas do mês bate com a soma manual dos turnos do seed", () => {
  it("novembro/2026: 5 ciclos de semana (16h × 2 pessoas) + 4 de fim de semana (60h × 2)", () => {
    const semana = gerarTurnosDoMes({
      jornada: jornadaSemana,
      regras: regrasSemana,
      offset: 0,
      mes: "2026-11",
      duplas,
      ultimoTurno: null,
      feriados: [],
    });
    const fds = gerarTurnosDoMes({
      jornada: jornadaFds,
      regras: regrasFds,
      offset: 2,
      mes: "2026-11",
      duplas,
      ultimoTurno: null,
      feriados: [],
    });
    const turnos: TurnoLike[] = [...semana, ...fds].map((t, i) => ({ ...t, id: `t${i}` }));

    const pessoas = duplas.flatMap((d) => [d.primarioId, d.secundarioId]);
    let total = 0;
    for (const p of pessoas) {
      total += horasPessoaMes(p, "2026-11", TZ, turnos, [], []).horasEspera;
    }
    // conferência manual: semana = 5 ciclos × 16h × 2 pessoas = 160h,
    // menos os turnos de 01–03/12 do ciclo que começa em 30/11 (3 × 4h × 2 = 24h),
    // que contam para dezembro. fds = 4 turnos × 60h × 2 pessoas = 480h; o último
    // (sexta 27/11 → segunda 30/11 07:00) não atravessa o mês.
    expect(total).toBe(160 - 24 + 480);

    // e o que saiu de novembro aparece em dezembro
    let dezDoCicloDeNov = 0;
    for (const p of pessoas) {
      dezDoCicloDeNov += horasPessoaMes(p, "2026-12", TZ, turnos, [], []).horasEspera;
    }
    expect(dezDoCicloDeNov).toBe(24);

    // dupla d3 pegou 1 semana (16h) e o primeiro fim de semana (60h)
    const eichner = horasPessoaMes("p-eichner", "2026-11", TZ, turnos, [], []);
    expect(eichner.horasEspera).toBe(76);
  });
});

describe("T18 — acionamento manual", () => {
  it("entra em horasAcionado da pessoa certa e não contamina horasEspera", () => {
    const turno = turnoFds60h();
    const acionamento = {
      pessoaId: "p-eichner",
      abertoEm: dataBrt("2026-11-07T21:00:00"),
      encerradoEm: dataBrt("2026-11-07T23:30:00"),
    };
    const primario = horasPessoaMes("p-eichner", "2026-11", TZ, [turno], [], [acionamento]);
    const secundario = horasPessoaMes("p-denyson", "2026-11", TZ, [turno], [], [acionamento]);

    expect(primario.horasAcionado).toBe(2.5);
    expect(primario.horasEspera).toBe(60); // espera não muda
    expect(secundario.horasAcionado).toBe(0);

    // campos separados: nunca somados num total único — o tipo não tem "total"
    expect(Object.keys(primario).sort()).toEqual(["horasAcionado", "horasEspera"]);
  });
});
