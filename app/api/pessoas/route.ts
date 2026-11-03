import { prisma } from "@/lib/db";
import { exigirAdmin, exigirSessao } from "@/lib/auth/guards";
import { serializarPessoas, telefoneE164Valido } from "@/lib/auth/serializers";
import { jsonErro, jsonOk, lerJson } from "@/lib/http";

/** MEMBER recebe só id, nome, email — aplicado na camada de serviço. */
export async function GET() {
  const guard = await exigirSessao();
  if (!guard.ok) return guard.resposta;

  const pessoas = await prisma.pessoa.findMany({ orderBy: { nome: "asc" } });
  return jsonOk(serializarPessoas(pessoas, guard.atual.papel));
}

export async function POST(req: Request) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const body = await lerJson<{
    nome?: string;
    email?: string;
    telefone?: string | null;
    regime?: "CLT" | "PJ" | "COOPERADO";
    papel?: "ADMIN" | "MEMBER";
    ativo?: boolean;
  }>(req);
  if (!body?.nome || !body.email) return jsonErro(422, "campos_obrigatorios");
  if (body.telefone && !telefoneE164Valido(body.telefone)) {
    return jsonErro(422, "telefone_invalido");
  }

  const existente = await prisma.pessoa.findUnique({ where: { email: body.email.toLowerCase() } });
  if (existente) return jsonErro(409, "email_ja_cadastrado");

  const pessoa = await prisma.pessoa.create({
    data: {
      nome: body.nome,
      email: body.email.toLowerCase(),
      telefone: body.telefone ?? null,
      regime: body.regime ?? "CLT",
      papel: body.papel ?? "MEMBER",
      ativo: body.ativo ?? false,
    },
  });
  return jsonOk(pessoa, 201);
}
