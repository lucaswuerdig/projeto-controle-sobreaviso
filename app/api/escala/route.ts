import { exigirSessao } from "@/lib/auth/guards";
import { listarEscala } from "@/lib/services/escala";
import { dataValida, jsonErro, jsonOk } from "@/lib/http";

export async function GET(req: Request) {
  const guard = await exigirSessao();
  if (!guard.ok) return guard.resposta;

  const url = new URL(req.url);
  const de = dataValida(url.searchParams.get("de"));
  const ate = dataValida(url.searchParams.get("ate"));
  const jornadaId = url.searchParams.get("jornadaId") ?? undefined;
  if (!de || !ate) return jsonErro(422, "periodo_invalido");

  const turnos = await listarEscala(de, ate, jornadaId || undefined);
  return jsonOk(turnos);
}
