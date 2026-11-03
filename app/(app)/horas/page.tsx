import { adminDaPagina } from "@/lib/auth/paginas";
import HorasClient from "./HorasClient";

export default async function HorasPage() {
  await adminDaPagina();
  return <HorasClient />;
}
