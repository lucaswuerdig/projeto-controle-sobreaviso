// Tratamento comum dos webhooks de voz. O :provider na rota permite rodar
// dois fornecedores em paralelo durante uma migração: cada rota delega ao
// verificarAssinatura e ao traduzirWebhook do adaptador correspondente e
// entrega um EventoChamada ao domínio — nenhum campo cru atravessa.

import type { RequisicaoCrua } from "@/lib/domain/ports/eventos";
import { jsonErro, jsonOk } from "@/lib/http";
import { voiceProviderPorNome } from "@/lib/providers/registry";
import { escalonamento } from "@/lib/services/escalonamento-producao";

export async function requisicaoCrua(req: Request): Promise<RequisicaoCrua> {
  const headers: Record<string, string> = {};
  req.headers.forEach((valor, chave) => {
    headers[chave.toLowerCase()] = valor;
  });
  return { headers, corpo: await req.text(), url: req.url };
}

export async function processarWebhookVoz(req: Request, providerNome: string) {
  let provider;
  try {
    provider = voiceProviderPorNome(providerNome);
  } catch {
    return jsonErro(404, "provider_desconhecido");
  }

  const crua = await requisicaoCrua(req);
  if (!provider.verificarAssinatura(crua)) {
    return jsonErro(401, "assinatura_invalida");
  }

  let evento;
  try {
    evento = provider.traduzirWebhook(crua);
  } catch {
    return jsonErro(400, "webhook_nao_reconhecido");
  }

  await escalonamento().processarEventoVoz(provider.nome, evento);
  return jsonOk({ ok: true });
}
