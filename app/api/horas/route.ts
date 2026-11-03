import { exigirAdmin } from "@/lib/auth/guards";
import { relatorioDeHoras } from "@/lib/services/horas";
import { jsonErro, jsonOk, mesValido } from "@/lib/http";

/** A rota inteira é bloqueada para MEMBER. */
export async function GET(req: Request) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const mes = new URL(req.url).searchParams.get("mes");
  if (!mesValido(mes)) return jsonErro(422, "mes_invalido");

  const relatorio = await relatorioDeHoras(mes);
  return jsonOk(relatorio);
}
