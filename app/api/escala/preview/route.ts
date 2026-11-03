import { prisma } from "@/lib/db";
import { exigirAdmin } from "@/lib/auth/guards";
import { previewEscala } from "@/lib/services/escala";
import { jsonErro, jsonOk, mesValido } from "@/lib/http";

/** Os turnos que SERIAM criados, sem gravar nada. */
export async function GET(req: Request) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const url = new URL(req.url);
  const jornadaId = url.searchParams.get("jornadaId");
  const mes = url.searchParams.get("mes");
  if (!jornadaId || !mesValido(mes)) return jsonErro(422, "campos_obrigatorios");

  const resultado = await previewEscala(jornadaId, mes);
  if (resultado.tipo !== "ok") {
    return resultado.tipo === "sem_jornada"
      ? jsonErro(404, "jornada_nao_encontrada")
      : jsonErro(422, "sem_duplas_ativas");
  }

  // Enriquecer com nomes para a UI do preview
  const ids = new Set<string>();
  for (const t of resultado.turnos) {
    ids.add(t.primarioId);
    ids.add(t.secundarioId);
  }
  const pessoas = await prisma.pessoa.findMany({
    where: { id: { in: [...ids] } },
    select: { id: true, nome: true },
  });
  const nomes = new Map(pessoas.map((p) => [p.id, p.nome]));

  return jsonOk({
    mes: resultado.mes,
    turnos: resultado.turnos.map((t) => ({
      ...t,
      primarioNome: nomes.get(t.primarioId) ?? t.primarioId,
      secundarioNome: nomes.get(t.secundarioId) ?? t.secundarioId,
    })),
    avisos: resultado.avisos,
    conflitos: resultado.conflitos,
  });
}
