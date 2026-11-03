import { NextResponse } from "next/server";
import { auth, type SessionUser } from "./config";

export interface Atual {
  pessoaId: string;
  papel: "ADMIN" | "MEMBER";
  nome: string;
  email: string;
}

export type GuardResult = { ok: true; atual: Atual } | { ok: false; resposta: NextResponse };

function erro(status: number, slug: string): NextResponse {
  return NextResponse.json({ erro: slug }, { status });
}

/** Sessão válida + pessoa ativa. */
export async function exigirSessao(): Promise<GuardResult> {
  const session = await auth();
  const user = session?.user as (SessionUser & { email?: string | null }) | undefined;
  if (!user?.pessoaId || !user.papel) {
    return { ok: false, resposta: erro(401, "nao_autenticado") };
  }
  if (!user.ativo) {
    return { ok: false, resposta: erro(403, "pessoa_inativa") };
  }
  return {
    ok: true,
    atual: {
      pessoaId: user.pessoaId,
      papel: user.papel,
      nome: user.name ?? "",
      email: user.email ?? "",
    },
  };
}

/** Sessão válida + papel ADMIN. Rotas ADMIN devolvem 403 para MEMBER. */
export async function exigirAdmin(): Promise<GuardResult> {
  const r = await exigirSessao();
  if (!r.ok) return r;
  if (r.atual.papel !== "ADMIN") {
    return { ok: false, resposta: erro(403, "acesso_negado") };
  }
  return r;
}
