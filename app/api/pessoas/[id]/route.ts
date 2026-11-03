import { prisma } from "@/lib/db";
import { exigirAdmin } from "@/lib/auth/guards";
import { telefoneE164Valido } from "@/lib/auth/serializers";
import { jsonErro, jsonOk, lerJson } from "@/lib/http";

/** Não existe DELETE: pessoa nunca é deletada — desativar via PATCH. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const { id } = await ctx.params;
  const atual = await prisma.pessoa.findUnique({ where: { id } });
  if (!atual) return jsonErro(404, "pessoa_nao_encontrada");

  const body = await lerJson<{
    nome?: string;
    telefone?: string | null;
    regime?: "CLT" | "PJ" | "COOPERADO";
    papel?: "ADMIN" | "MEMBER";
    ativo?: boolean;
  }>(req);
  if (!body) return jsonErro(400, "corpo_invalido");
  if (body.telefone && !telefoneE164Valido(body.telefone)) {
    return jsonErro(422, "telefone_invalido");
  }

  const pessoa = await prisma.pessoa.update({
    where: { id },
    data: {
      ...(body.nome !== undefined ? { nome: body.nome } : {}),
      ...(body.telefone !== undefined ? { telefone: body.telefone } : {}),
      ...(body.regime !== undefined ? { regime: body.regime } : {}),
      ...(body.papel !== undefined ? { papel: body.papel } : {}),
      ...(body.ativo !== undefined ? { ativo: body.ativo } : {}),
    },
  });
  return jsonOk(pessoa);
}
