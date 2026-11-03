import { redirect } from "next/navigation";
import { auth, type SessionUser } from "@/lib/auth/config";
import Sidebar from "@/components/Sidebar";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const user = session?.user as SessionUser | undefined;
  if (!user?.pessoaId || !user.papel || !user.ativo) redirect("/login");

  return (
    <div className="flex min-h-screen">
      <Sidebar papel={user.papel} nome={user.name ?? user.email ?? ""} />
      <main className="flex-1 p-8 max-w-screen-2xl">{children}</main>
    </div>
  );
}
