import { sessaoDaPagina } from "@/lib/auth/paginas";
import EscalaClient from "./EscalaClient";

export default async function EscalaPage() {
  const atual = await sessaoDaPagina();
  return <EscalaClient papel={atual.papel} />;
}
