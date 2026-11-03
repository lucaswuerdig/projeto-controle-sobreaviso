import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { prisma } from "@/lib/db";

/**
 * NextAuth com provider Google, restrito ao domínio corporativo.
 * Primeiro acesso cria a pessoa como MEMBER e inativa — um ADMIN ativa.
 * Não há cadastro por senha. Sessão JWT (sem adapter de banco).
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: process.env.NEXTAUTH_SECRET,
  trustHost: true,
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    }),
  ],
  callbacks: {
    async signIn({ user }) {
      const email = user.email?.toLowerCase();
      if (!email) return false;
      const dominio = (process.env.ALLOWED_EMAIL_DOMAIN ?? "").toLowerCase();
      if (dominio && !email.endsWith(`@${dominio}`)) return false;

      await prisma.pessoa.upsert({
        where: { email },
        update: {},
        create: { email, nome: user.name ?? email, papel: "MEMBER", ativo: false },
      });
      return true;
    },
    async jwt({ token }) {
      return token;
    },
    async session({ session }) {
      // Papel e status vêm sempre do banco — editáveis sem novo login.
      if (session.user?.email) {
        const pessoa = await prisma.pessoa.findUnique({
          where: { email: session.user.email.toLowerCase() },
          select: { id: true, nome: true, papel: true, ativo: true },
        });
        if (pessoa) {
          (session.user as SessionUser).pessoaId = pessoa.id;
          (session.user as SessionUser).papel = pessoa.papel;
          (session.user as SessionUser).ativo = pessoa.ativo;
          session.user.name = pessoa.nome;
        }
      }
      return session;
    },
  },
});

export interface SessionUser {
  pessoaId?: string;
  papel?: "ADMIN" | "MEMBER";
  ativo?: boolean;
  name?: string | null;
  email?: string | null;
}
