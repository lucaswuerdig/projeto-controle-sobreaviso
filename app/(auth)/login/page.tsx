import { redirect } from "next/navigation";
import { auth, signIn } from "@/lib/auth/config";
import type { SessionUser } from "@/lib/auth/config";
import { ShieldCheck } from "lucide-react";

export default async function LoginPage() {
  const session = await auth();
  const user = session?.user as SessionUser | undefined;
  if (user?.pessoaId && user.ativo) redirect("/escala");

  const aguardandoAtivacao = Boolean(user?.pessoaId && !user.ativo);

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="card w-full max-w-sm flex flex-col gap-6 items-center text-center">
        <div
          className="flex items-center justify-center w-12 h-12 rounded-full"
          style={{ background: "rgba(155,106,250,.12)" }}
        >
          <ShieldCheck size={20} color="var(--c-purple)" aria-hidden="true" />
        </div>
        <div>
          <h1 className="titulo-tela">Sobreaviso Appmax</h1>
          <p className="texto-secundario mt-2 text-sm">
            Escala de sobreaviso, substituições e relatório de horas
          </p>
        </div>

        {aguardandoAtivacao ? (
          <p className="faixa-aviso w-full">
            Seu acesso foi criado e aguarda ativação por um administrador.
          </p>
        ) : null}

        <form
          className="w-full"
          action={async () => {
            "use server";
            await signIn("google", { redirectTo: "/escala" });
          }}
        >
          <button type="submit" className="btn-primary w-full">
            Entrar com Google
          </button>
        </form>
        <p className="texto-terciario text-xs">
          Acesso restrito ao domínio corporativo
        </p>
      </div>
    </main>
  );
}
