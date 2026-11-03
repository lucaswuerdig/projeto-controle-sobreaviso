import { adminDaPagina } from "@/lib/auth/paginas";
import PessoasClient from "./PessoasClient";

export default async function PessoasPage() {
  await adminDaPagina();
  return <PessoasClient />;
}
