import { prisma } from "@/lib/db";
import { horasPessoaMes, turnosPessoaMes } from "@/lib/domain/horas";
import { intervaloDoMes, formatHorasDecimal } from "@/lib/domain/util";
import { TZ_PADRAO } from "@/lib/http";

export interface LinhaHoras {
  pessoaId: string;
  nome: string;
  email: string;
  regime: string;
  turnos: number;
  horasEspera: number;
  horasAcionado: number;
}

export interface RelatorioHoras {
  mes: string;
  porRegime: Record<string, LinhaHoras[]>;
  totais: Record<string, { horasEspera: number; horasAcionado: number }>;
}

export async function relatorioDeHoras(mes: string): Promise<RelatorioHoras> {
  const bounds = intervaloDoMes(mes, TZ_PADRAO);

  const turnos = await prisma.turno.findMany({
    where: { inicio: { lt: bounds.fim }, fim: { gt: bounds.inicio } },
  });
  const substituicoes = await prisma.substituicao.findMany({
    where: { inicio: { lt: bounds.fim }, fim: { gt: bounds.inicio } },
  });
  const acionamentos = await prisma.acionamento.findMany({
    where: {
      abertoEm: { lt: bounds.fim },
      encerradoEm: { not: null, gt: bounds.inicio },
    },
  });

  const pessoaIds = new Set<string>();
  for (const t of turnos) {
    pessoaIds.add(t.primarioId);
    pessoaIds.add(t.secundarioId);
  }
  for (const s of substituicoes) {
    pessoaIds.add(s.pessoaSaiuId);
    pessoaIds.add(s.pessoaEntrouId);
  }
  for (const a of acionamentos) if (a.pessoaId) pessoaIds.add(a.pessoaId);

  const pessoas = await prisma.pessoa.findMany({ where: { id: { in: [...pessoaIds] } } });

  const linhas: LinhaHoras[] = pessoas
    .map((p) => {
      const horas = horasPessoaMes(p.id, mes, TZ_PADRAO, turnos, substituicoes, acionamentos);
      return {
        pessoaId: p.id,
        nome: p.nome,
        email: p.email,
        regime: p.regime,
        turnos: turnosPessoaMes(p.id, mes, TZ_PADRAO, turnos),
        horasEspera: horas.horasEspera,
        horasAcionado: horas.horasAcionado,
      };
    })
    .filter((l) => l.turnos > 0 || l.horasEspera !== 0 || l.horasAcionado !== 0)
    .sort((a, b) => a.nome.localeCompare(b.nome));

  const porRegime: Record<string, LinhaHoras[]> = { COOPERADO: [], PJ: [], CLT: [] };
  for (const linha of linhas) {
    (porRegime[linha.regime] ??= []).push(linha);
  }

  const totais: Record<string, { horasEspera: number; horasAcionado: number }> = {};
  for (const [regime, grupo] of Object.entries(porRegime)) {
    totais[regime] = {
      horasEspera: Math.round(grupo.reduce((acc, l) => acc + l.horasEspera, 0) * 100) / 100,
      horasAcionado: Math.round(grupo.reduce((acc, l) => acc + l.horasAcionado, 0) * 100) / 100,
    };
  }

  return { mes, porRegime, totais };
}

/** CSV: nome,email,regime,mes,horas_espera,horas_acionado — decimal com ponto, duas casas. */
export function relatorioParaCsv(relatorio: RelatorioHoras): string {
  const linhas = ["nome,email,regime,mes,horas_espera,horas_acionado"];
  for (const grupo of Object.values(relatorio.porRegime)) {
    for (const l of grupo) {
      const nome = l.nome.includes(",") ? `"${l.nome}"` : l.nome;
      linhas.push(
        `${nome},${l.email},${l.regime},${relatorio.mes},${formatHorasDecimal(l.horasEspera)},${formatHorasDecimal(l.horasAcionado)}`
      );
    }
  }
  return linhas.join("\n") + "\n";
}
