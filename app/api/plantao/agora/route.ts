import { exigirSessao } from "@/lib/auth/guards";
import { plantaoAgora } from "@/lib/services/plantao";
import { jsonOk } from "@/lib/http";

export async function GET(req: Request) {
  const guard = await exigirSessao();
  if (!guard.ok) return guard.resposta;

  const jornadaId = new URL(req.url).searchParams.get("jornadaId") ?? undefined;
  const resultado = await plantaoAgora(new Date(), jornadaId || undefined);
  return jsonOk(resultado);
}
