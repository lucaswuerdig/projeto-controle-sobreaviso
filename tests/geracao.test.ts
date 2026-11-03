import { describe, expect, it } from "vitest";
import { DateTime } from "luxon";
import {
  avisosColisaoEntreJornadas,
  encontrarConflitos,
  gerarTurnosDoMes,
} from "@/lib/domain/geracao";
import { horasPorCiclo } from "@/lib/domain/regras";
import { duracaoHoras } from "@/lib/domain/util";
import { TZ, dataBrt, duplas, jornadaFds, jornadaSemana, regrasFds, regrasSemana } from "./fixtures";

const semParametros = { duplas, ultimoTurno: null, feriados: [] };

describe("T1 — expansão da jornada Semana", () => {
  it("gera 4 turnos de 4h por ciclo, nos dias certos", () => {
    const turnos = gerarTurnosDoMes({
      jornada: jornadaSemana,
      regras: regrasSemana,
      offset: 0,
      mes: "2026-11",
      ...semParametros,
    });
    // novembro/2026 tem 5 segundas (2, 9, 16, 23, 30) → 5 ciclos × 4 turnos
    expect(turnos).toHaveLength(20);

    const primeiroCiclo = turnos.slice(0, 4);
    for (const t of primeiroCiclo) expect(duracaoHoras(t)).toBe(4);

    const dias = primeiroCiclo.map((t) =>
      DateTime.fromJSDate(t.inicio, { zone: TZ }).toFormat("yyyy-MM-dd HH:mm")
    );
    expect(dias).toEqual([
      "2026-11-02 19:00",
      "2026-11-03 19:00",
      "2026-11-04 19:00",
      "2026-11-05 19:00",
    ]);
    expect(horasPorCiclo(regrasSemana, TZ)).toBe(16);
  });
});

describe("T2 — expansão da jornada Fim de semana", () => {
  it("gera UM turno contínuo de 60h, de sexta 19:00 a segunda 07:00", () => {
    const turnos = gerarTurnosDoMes({
      jornada: jornadaFds,
      regras: regrasFds,
      offset: 2,
      mes: "2026-11",
      ...semParametros,
    });
    // novembro/2026 tem 4 sextas (6, 13, 20, 27) → 1 turno por ciclo, não 3
    expect(turnos).toHaveLength(4);
    const primeiro = turnos[0];
    expect(duracaoHoras(primeiro)).toBe(60);
    expect(DateTime.fromJSDate(primeiro.inicio, { zone: TZ }).toFormat("ccc yyyy-MM-dd HH:mm")).toBe(
      "Fri 2026-11-06 19:00"
    );
    expect(DateTime.fromJSDate(primeiro.fim, { zone: TZ }).toFormat("ccc yyyy-MM-dd HH:mm")).toBe(
      "Mon 2026-11-09 07:00"
    );
    expect(horasPorCiclo(regrasFds, TZ)).toBe(60);
  });
});

describe("T3 — geração de 5 ciclos", () => {
  it("cada dupla aparece exatamente uma vez por jornada", () => {
    // novembro/2026 tem 5 segundas; janeiro/2027 tem 5 sextas
    const semana = gerarTurnosDoMes({
      jornada: jornadaSemana,
      regras: regrasSemana,
      offset: 0,
      mes: "2026-11",
      ...semParametros,
    });
    const ciclosSemana = new Map<string, Set<string>>();
    for (const t of semana) {
      if (!ciclosSemana.has(t.duplaId)) ciclosSemana.set(t.duplaId, new Set());
      ciclosSemana.get(t.duplaId)!.add(t.cicloId + ":" + DateTime.fromJSDate(t.inicio).toFormat("WW"));
    }
    expect(new Set(semana.map((t) => t.duplaId)).size).toBe(5);

    const fds = gerarTurnosDoMes({
      jornada: jornadaFds,
      regras: regrasFds,
      offset: 2,
      mes: "2027-01",
      ...semParametros,
    });
    expect(fds).toHaveLength(5);
    expect(new Set(fds.map((t) => t.duplaId)).size).toBe(5);
  });
});

describe("T4 — defasagem com offset = 2", () => {
  it("nenhuma dupla pega noites de semana e o fim de semana colado", () => {
    const semana = gerarTurnosDoMes({
      jornada: jornadaSemana,
      regras: regrasSemana,
      offset: 0,
      mes: "2026-11",
      ...semParametros,
    });
    const fdsComOffset = gerarTurnosDoMes({
      jornada: jornadaFds,
      regras: regrasFds,
      offset: 2,
      mes: "2026-11",
      ...semParametros,
    });
    expect(avisosColisaoEntreJornadas(fdsComOffset, semana)).toHaveLength(0);

    // sem o offset, a mesma dupla emendaria quinta 23:00 com sexta 19:00
    const fdsSemOffset = gerarTurnosDoMes({
      jornada: jornadaFds,
      regras: regrasFds,
      offset: 0,
      mes: "2026-11",
      ...semParametros,
    });
    expect(avisosColisaoEntreJornadas(fdsSemOffset, semana).length).toBeGreaterThan(0);
  });
});

describe("T5 — idempotência", () => {
  it("gerar o mesmo mês duas vezes encontra conflitos e não grava nada", () => {
    const params = {
      jornada: jornadaSemana,
      regras: regrasSemana,
      offset: 0,
      mes: "2026-11",
      ...semParametros,
    };
    const primeira = gerarTurnosDoMes(params).map((t, i) => ({ ...t, id: `t${i}` }));
    const segunda = gerarTurnosDoMes(params);
    const conflitos = encontrarConflitos(segunda, primeira);
    expect(conflitos.length).toBeGreaterThan(0);
    expect(conflitos[0].turnoExistenteId).toBeDefined();
    expect(conflitos[0].inicio).toBeTruthy();
  });
});

describe("T11 — feriado com extensão", () => {
  it("turno que termina em 12/10 passa a terminar em 13/10 às 07:00", () => {
    const turnos = gerarTurnosDoMes({
      jornada: jornadaFds,
      regras: regrasFds,
      offset: 2,
      mes: "2026-10",
      duplas,
      ultimoTurno: null,
      feriados: [{ data: "2026-10-12", estendeTurnoAnterior: true }],
    });
    const turno = turnos.find(
      (t) => DateTime.fromJSDate(t.inicio, { zone: TZ }).toFormat("yyyy-MM-dd") === "2026-10-09"
    );
    expect(turno).toBeDefined();
    expect(DateTime.fromJSDate(turno!.fim, { zone: TZ }).toFormat("yyyy-MM-dd HH:mm")).toBe(
      "2026-10-13 07:00"
    );
  });
});

describe("T15 — gerar dezembro depois de novembro", () => {
  it("o rodízio continua de onde parou, não reinicia na dupla 1", () => {
    const novembro = gerarTurnosDoMes({
      jornada: jornadaFds,
      regras: regrasFds,
      offset: 2,
      mes: "2026-11",
      ...semParametros,
    });
    // handoffs de nov (4 sextas), offset 2 → índices 2, 3, 4, 0
    expect(novembro.map((t) => t.duplaId)).toEqual(["d3", "d4", "d5", "d1"]);

    const ultimo = novembro[novembro.length - 1];
    const dezembro = gerarTurnosDoMes({
      jornada: jornadaFds,
      regras: regrasFds,
      offset: 2,
      mes: "2026-12",
      duplas,
      ultimoTurno: { duplaId: ultimo.duplaId },
      feriados: [],
    });
    // continua: d2, d3, d4, d5 — reiniciar daria d3 de novo
    expect(dezembro.map((t) => t.duplaId)).toEqual(["d2", "d3", "d4", "d5"]);
  });
});

describe("T16 — turno que atravessa a virada do mês", () => {
  it("é gerado com o mês em que começa; o mês seguinte começa no handoff seguinte, sem órfão nem duplicado", () => {
    const janeiro = gerarTurnosDoMes({
      jornada: jornadaFds,
      regras: regrasFds,
      offset: 2,
      mes: "2027-01",
      ...semParametros,
    });
    // janeiro/2027 tem 5 sextas (1, 8, 15, 22, 29); o último turno
    // começa sexta 29/01 19:00 e termina segunda 01/02 07:00 — atravessa
    const ultimo = janeiro[janeiro.length - 1];
    expect(DateTime.fromJSDate(ultimo.inicio, { zone: TZ }).toFormat("yyyy-MM-dd HH:mm")).toBe(
      "2027-01-29 19:00"
    );
    expect(DateTime.fromJSDate(ultimo.fim, { zone: TZ }).toFormat("yyyy-MM-dd HH:mm")).toBe(
      "2027-02-01 07:00"
    );

    const fevereiro = gerarTurnosDoMes({
      jornada: jornadaFds,
      regras: regrasFds,
      offset: 2,
      mes: "2027-02",
      duplas,
      ultimoTurno: { duplaId: ultimo.duplaId },
      feriados: [],
    });
    // fevereiro começa no handoff seguinte (sexta 05/02), sem duplicar a virada
    expect(DateTime.fromJSDate(fevereiro[0].inicio, { zone: TZ }).toFormat("yyyy-MM-dd HH:mm")).toBe(
      "2027-02-05 19:00"
    );
    const comIds = janeiro.map((t, i) => ({ ...t, id: `jan${i}` }));
    expect(encontrarConflitos(fevereiro, comIds)).toHaveLength(0);
  });
});

describe("regra de borda — handoff de fim de mês cobre o começo do mês seguinte", () => {
  it("a semana do handoff de 30/11 cobre noites de 01 a 03/12 e dezembro começa em 07/12", () => {
    const novembro = gerarTurnosDoMes({
      jornada: jornadaSemana,
      regras: regrasSemana,
      offset: 0,
      mes: "2026-11",
      ...semParametros,
    });
    const dezembro = gerarTurnosDoMes({
      jornada: jornadaSemana,
      regras: regrasSemana,
      offset: 0,
      mes: "2026-12",
      duplas,
      ultimoTurno: { duplaId: novembro[novembro.length - 1].duplaId },
      feriados: [],
    });
    const ultimoNov = novembro[novembro.length - 1];
    expect(DateTime.fromJSDate(ultimoNov.inicio, { zone: TZ }).toFormat("yyyy-MM-dd")).toBe("2026-12-03");
    expect(DateTime.fromJSDate(dezembro[0].inicio, { zone: TZ }).toFormat("yyyy-MM-dd")).toBe("2026-12-07");
    const comIds = novembro.map((t, i) => ({ ...t, id: `nov${i}` }));
    expect(encontrarConflitos(dezembro, comIds)).toHaveLength(0);
  });
});

describe("dataBrt helper", () => {
  it("interpreta horário local de São Paulo", () => {
    const d = dataBrt("2026-11-06T19:00:00");
    expect(DateTime.fromJSDate(d, { zone: TZ }).toFormat("HH:mm")).toBe("19:00");
  });
});
