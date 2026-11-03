import { prisma } from "@/lib/db";
import { resolverCobertura } from "@/lib/domain/cobertura";

export interface CoberturaAgora {
  cobertura: {
    primario: { id: string; nome: string };
    secundario: { id: string; nome: string };
    turno: {
      id: string;
      jornada: { id: string; nome: string };
      inicio: string;
      fim: string;
    };
  } | null;
}

/**
 * Quem está de sobreaviso agora. Quando nenhum turno cobre o instante,
 * devolve { cobertura: null } explicitamente — nunca o turno mais próximo.
 */
export async function plantaoAgora(instante: Date, jornadaId?: string): Promise<CoberturaAgora> {
  const turnos = await prisma.turno.findMany({
    where: {
      ...(jornadaId ? { jornadaId } : {}),
      inicio: { lte: instante },
      fim: { gt: instante },
    },
    include: {
      jornada: { select: { id: true, nome: true } },
      substituicoes: true,
    },
  });

  const resolvido = resolverCobertura(
    instante,
    turnos,
    turnos.flatMap((t) => t.substituicoes)
  );
  if (!resolvido) return { cobertura: null };

  const turno = turnos.find((t) => t.id === resolvido.turno.id)!;
  const pessoas = await prisma.pessoa.findMany({
    where: { id: { in: [resolvido.primarioId, resolvido.secundarioId] } },
    select: { id: true, nome: true },
  });
  const porId = new Map(pessoas.map((p) => [p.id, p]));

  return {
    cobertura: {
      primario: porId.get(resolvido.primarioId) ?? { id: resolvido.primarioId, nome: "?" },
      secundario: porId.get(resolvido.secundarioId) ?? { id: resolvido.secundarioId, nome: "?" },
      turno: {
        id: turno.id,
        jornada: turno.jornada,
        inicio: turno.inicio.toISOString(),
        fim: turno.fim.toISOString(),
      },
    },
  };
}
