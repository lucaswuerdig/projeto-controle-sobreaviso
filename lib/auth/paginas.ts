import { redirect } from "next/navigation";
import { auth, type SessionUser } from "./config";

/** Guard de página: sessão ativa. Redireciona para /login quando não há. */
export async function sessaoDaPagina(): Promise<{
  pessoaId: string;
  papel: "ADMIN" | "MEMBER";
  nome: string;
}> {
  const session = await auth();
  const user = session?.user as SessionUser | undefined;
  if (!user?.pessoaId || !user.papel || !user.ativo) redirect("/login");
  return { pessoaId: user.pessoaId, papel: user.papel, nome: user.name ?? "" };
}

/** Guard de página ADMIN: MEMBER é redirecionado para /escala. */
export async function adminDaPagina() {
  const atual = await sessaoDaPagina();
  if (atual.papel !== "ADMIN") redirect("/escala");
  return atual;
}
