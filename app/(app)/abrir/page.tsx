import { sessaoDaPagina } from "@/lib/auth/paginas";
import AbrirClient from "./AbrirClient";
import RodarEscalonamento from "./RodarEscalonamento";

export default async function AbrirPage() {
  const atual = await sessaoDaPagina();
  return (
    <div className="flex flex-col gap-10">
      <AbrirClient />
      {atual.papel === "ADMIN" && <RodarEscalonamento />}
    </div>
  );
}
