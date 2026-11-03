import { adminDaPagina } from "@/lib/auth/paginas";
import JornadasClient from "./JornadasClient";

export default async function JornadasPage() {
  await adminDaPagina();
  return <JornadasClient />;
}
