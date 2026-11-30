// Clique nos botões da mensagem do Slack. O endpoint resolve o usuário do
// Slack para a Pessoa pelo e-mail e aplica a MESMA transição de estado que a
// voz aplicaria — o canal muda, a regra não. Reenvios (X-Slack-Retry-Num)
// são absorvidos pela chave de idempotência do evento traduzido.

import { jsonErro } from "@/lib/http";
import { chatProvider } from "@/lib/providers/registry";
import { escalonamento } from "@/lib/services/escalonamento-producao";
import { requisicaoCrua } from "@/lib/services/webhook-voz";

export async function POST(req: Request) {
  const chat = chatProvider();
  if (!chat) return jsonErro(503, "chat_nao_configurado");

  const crua = await requisicaoCrua(req);
  if (!chat.verificarAssinatura(crua)) return jsonErro(401, "assinatura_invalida");

  let evento;
  try {
    evento = chat.traduzirWebhook(crua);
  } catch {
    return jsonErro(400, "webhook_nao_reconhecido");
  }

  await escalonamento().processarEventoChat(evento);

  // 200 vazio sempre: corpo na resposta de interatividade substituiria a
  // mensagem no canal. Erros de transição já ficam registrados na timeline.
  return new Response("", { status: 200 });
}
