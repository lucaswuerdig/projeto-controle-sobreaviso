import { adminDaPagina } from "@/lib/auth/paginas";
import SubstituicoesClient from "./SubstituicoesClient";

export default async function SubstituicoesPage() {
  await adminDaPagina();
  return <SubstituicoesClient />;
}
