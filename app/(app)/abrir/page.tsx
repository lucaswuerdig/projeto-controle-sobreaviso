import { sessaoDaPagina } from "@/lib/auth/paginas";
import AbrirClient from "./AbrirClient";

export default async function AbrirPage() {
  await sessaoDaPagina();
  return <AbrirClient />;
}
