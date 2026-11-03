import type { DuplaInfo, JornadaInfo, RegraInfo } from "@/lib/domain/tipos";

export const TZ = "America/Sao_Paulo";

export const jornadaSemana: JornadaInfo = {
  id: "j-semana",
  nome: "Semana",
  timezone: TZ,
  handoffDiaSemana: 1, // segunda
  handoffHora: "09:00",
};

export const regrasSemana: RegraInfo[] = [
  { diasSemana: [1, 2, 3, 4], horaInicio: "19:00", horaFim: "23:00" },
];

export const jornadaFds: JornadaInfo = {
  id: "j-fds",
  nome: "Fim de semana",
  timezone: TZ,
  handoffDiaSemana: 5, // sexta
  handoffHora: "12:00",
};

export const regrasFds: RegraInfo[] = [
  { diasSemana: [5], horaInicio: "19:00", horaFim: "23:59" },
  { diasSemana: [6, 0], horaInicio: "00:00", horaFim: "23:59" },
  { diasSemana: [1], horaInicio: "00:00", horaFim: "07:00" },
];

// Cinco duplas do cenário real (ordem do rodízio)
export const duplas: DuplaInfo[] = [
  { id: "d1", ordem: 1, primarioId: "p-tonel", secundarioId: "p-raghi" },
  { id: "d2", ordem: 2, primarioId: "p-steve", secundarioId: "p-gustavo" },
  { id: "d3", ordem: 3, primarioId: "p-eichner", secundarioId: "p-denyson" },
  { id: "d4", ordem: 4, primarioId: "p-vinicius", secundarioId: "p-otavio" },
  { id: "d5", ordem: 5, primarioId: "p-carlos", secundarioId: "p-rafael" },
];

export function dataBrt(iso: string): Date {
  // interpreta o ISO local no timezone de São Paulo (UTC-3, sem DST hoje)
  return new Date(`${iso}-03:00`);
}
