import { describe, expect, it } from "vitest";
import { intervaloTocaMesFechado, mesEstaFechado } from "@/lib/domain/fechamento";
import { horasPessoaMes } from "@/lib/domain/horas";
import { TZ, dataBrt } from "./fixtures";

const fechamentos = [{ mes: "2026-11", status: "FECHADO" as const }];

describe("T17 — mês fechado", () => {
  it("substituição que toca o período fechado é recusada (423)", () => {
    const mes = intervaloTocaMesFechado(
      { inicio: dataBrt("2026-11-07T00:00:00"), fim: dataBrt("2026-11-07T12:00:00") },
      TZ,
      fechamentos
    );
    expect(mes).toBe("2026-11");
  });

  it("acionamento com abertura dentro do período fechado é recusado (423)", () => {
    const mes = intervaloTocaMesFechado(
      { inicio: dataBrt("2026-11-20T21:00:00"), fim: dataBrt("2026-11-20T22:00:00") },
      TZ,
      fechamentos
    );
    expect(mes).toBe("2026-11");
  });

  it("geração de escala para o mês fechado é recusada (423)", () => {
    expect(mesEstaFechado("2026-11", fechamentos)).toBe(true);
    expect(mesEstaFechado("2026-12", fechamentos)).toBe(false);
  });

  it("um mês sem registro é considerado aberto", () => {
    expect(mesEstaFechado("2026-10", [])).toBe(false);
  });

  it("turno que atravessa a virada: a parte de novembro travada, a de dezembro livre", () => {
    // intervalo só em dezembro não toca novembro fechado
    const livre = intervaloTocaMesFechado(
      { inicio: dataBrt("2026-12-01T00:00:00"), fim: dataBrt("2026-12-01T07:00:00") },
      TZ,
      fechamentos
    );
    expect(livre).toBeNull();

    // intervalo que atravessa toca os dois meses → bloqueado pelo fechado
    const bloqueado = intervaloTocaMesFechado(
      { inicio: dataBrt("2026-11-30T19:00:00"), fim: dataBrt("2026-12-01T07:00:00") },
      TZ,
      fechamentos
    );
    expect(bloqueado).toBe("2026-11");
  });

  it("a exportação continua funcionando: fechar não congela números, só impede que os insumos mudem", () => {
    const turno = {
      id: "t1",
      jornadaId: "j",
      duplaId: "d",
      primarioId: "p1",
      secundarioId: "p2",
      inicio: dataBrt("2026-11-06T19:00:00"),
      fim: dataBrt("2026-11-09T07:00:00"),
    };
    const horas = horasPessoaMes("p1", "2026-11", TZ, [turno], [], []);
    expect(horas.horasEspera).toBe(60);
  });
});
