import { prisma } from "@/lib/db";
import { exigirAdmin } from "@/lib/auth/guards";
import { jsonErro, jsonOk, lerJson } from "@/lib/http";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const { id } = await ctx.params;
  const atual = await prisma.dupla.findUnique({ where: { id } });
  if (!atual) return jsonErro(404, "dupla_nao_encontrada");

  const body = await lerJson<{
    ordem?: number;
    primarioId?: string;
    secundarioId?: string;
    ativo?: boolean;
  }>(req);
  if (!body) return jsonErro(400, "corpo_invalido");

  const primarioId = body.primarioId ?? atual.primarioId;
  const secundarioId = body.secundarioId ?? atual.secundarioId;
  // V1 — pessoa não pode ser primário e secundário da mesma dupla
  if (primarioId === secundarioId) return jsonErro(422, "primario_igual_secundario");

  const dupla = await prisma.dupla.update({
    where: { id },
    data: body,
    include: {
      primario: { select: { id: true, nome: true } },
      secundario: { select: { id: true, nome: true } },
    },
  });
  return jsonOk(dupla);
}
