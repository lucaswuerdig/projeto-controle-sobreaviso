import { exigirAdmin } from "@/lib/auth/guards";
import { gerarEscala } from "@/lib/services/escala";
import { jsonErro, jsonOk, lerJson, mesValido } from "@/lib/http";

export async function POST(req: Request) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const body = await lerJson<{ jornadaId?: string; mes?: string }>(req);
  if (!body?.jornadaId || !mesValido(body.mes)) return jsonErro(422, "campos_obrigatorios");

  const resultado = await gerarEscala(body.jornadaId, body.mes);
  switch (resultado.tipo) {
    case "ok":
      return jsonOk(
        {
          cicloId: resultado.cicloId,
          turnos: resultado.turnos.map((t) => ({
            jornadaId: t.jornadaId,
            duplaId: t.duplaId,
            primarioId: t.primarioId,
            secundarioId: t.secundarioId,
            inicio: t.inicio.toISOString(),
            fim: t.fim.toISOString(),
          })),
          avisos: resultado.avisos,
        },
        201
      );
    case "conflito":
      return jsonErro(409, "conflito_de_turnos", { conflitos: resultado.conflitos });
    case "mes_fechado":
      return jsonErro(423, "mes_fechado", { mes: resultado.mes });
    case "sem_jornada":
      return jsonErro(404, "jornada_nao_encontrada");
    case "sem_duplas":
      return jsonErro(422, "sem_duplas_ativas");
  }
}
