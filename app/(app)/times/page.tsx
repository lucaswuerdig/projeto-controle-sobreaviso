import { adminDaPagina } from "@/lib/auth/paginas";
import TimesClient from "./TimesClient";

export default async function TimesPage() {
  await adminDaPagina();
  return <TimesClient />;
}
