// Cron a cada 1 minuto: varre acionamentos com proximaEscalacaoEm vencida.
// Vercel é serverless — não existe processo vivo esperando 10 minutos; o
// cron com claim atômico (SKIP LOCKED) é o que substitui o timer, e impede
// escalonamento duplicado quando duas execuções se cruzam (T14).

import { jsonErro, jsonOk } from "@/lib/http";
import { escalonamento } from "@/lib/services/escalonamento-producao";

export async function GET(req: Request) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo) return jsonErro(503, "cron_nao_configurado");
  if (req.headers.get("authorization") !== `Bearer ${segredo}`) {
    return jsonErro(401, "nao_autorizado");
  }

  const r = await escalonamento().tick();
  return jsonOk(r);
}
