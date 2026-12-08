// Disparo manual da rotina de escalonamento (tarefa 003). Faz exatamente o
// que o cron faz — mesmo tick(), mesmo claim com SKIP LOCKED — então rodar o
// botão junto com o cron não escala nada duas vezes. Existe enquanto o
// projeto está no plano Hobby da Vercel, que só aceita cron diário.

import { exigirAdmin } from "@/lib/auth/guards";
import { jsonOk } from "@/lib/http";
import { escalonamento } from "@/lib/services/escalonamento-producao";

export async function POST() {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const r = await escalonamento().tick();
  return jsonOk(r);
}
