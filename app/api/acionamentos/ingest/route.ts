// Porta de entrada do monitoramento: mesma abertura do formulário, com
// chave de API em vez de sessão. Aceita dedupKey para não abrir 50 chamados
// do mesmo alerta (T13). O monitoramento não depende do Slack nem de um
// humano para acordar alguém.

import { dataValida, jsonErro, jsonOk, lerJson } from "@/lib/http";
import { validarAbertura, type CorpoAbertura } from "@/lib/services/abertura";
import { escalonamento } from "@/lib/services/escalonamento-producao";
import { timingSafeEqual } from "node:crypto";

function chaveValida(recebida: string | null, esperada: string): boolean {
  if (!recebida) return false;
  const a = Buffer.from(recebida);
  const b = Buffer.from(esperada);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  const esperada = process.env.ACIONAMENTOS_API_KEY;
  if (!esperada) return jsonErro(503, "ingest_nao_configurado");
  if (!chaveValida(req.headers.get("x-api-key"), esperada)) {
    return jsonErro(401, "chave_invalida");
  }

  const body = await lerJson<CorpoAbertura & { abertoPorEmail?: string }>(req);
  const v = validarAbertura(body);
  if (!v.ok) return jsonErro(422, v.erro);

  const resultado = await escalonamento().abrir({
    severidade: v.dados.severidade,
    titulo: v.dados.titulo,
    descricao: v.dados.descricao,
    origem: "API",
    // Não há abertura anônima: a origem de monitoramento fica identificada.
    abertoPorEmail: body?.abertoPorEmail?.toLowerCase() ?? "monitoramento",
    abertoPorId: null,
    desdeQuando: dataValida(v.dados.desdeQuando),
    clienteAfetado: v.dados.clienteAfetado ?? null,
    contexto: v.dados.contexto ?? null,
    alcance: v.dados.alcance ?? null,
    perdaFinanceira: v.dados.perdaFinanceira ?? null,
    comoReproduzir: v.dados.comoReproduzir ?? null,
    jaTentou: v.dados.jaTentou ?? null,
    dedupKey: v.dados.dedupKey ?? null,
  });

  if (resultado.tipo === "erro") return jsonErro(resultado.status, resultado.erro, resultado.contexto);
  return jsonOk(
    {
      id: resultado.acionamento.id,
      status: resultado.acionamento.status,
      nivelAtual: resultado.acionamento.nivelAtual,
      notificando: resultado.notificando,
      dedup: resultado.dedup,
      aciona: resultado.aciona,
    },
    resultado.dedup ? 200 : 201
  );
}
