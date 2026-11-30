import { exigirAdmin, exigirSessao } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { dataValida, jsonErro, jsonOk, lerJson, mesValido } from "@/lib/http";
import { validarAbertura, type CorpoAbertura } from "@/lib/services/abertura";
import { escalonamento } from "@/lib/services/escalonamento-producao";
import { listarAcionamentos } from "@/lib/services/acionamentos";

/** Abre um chamado real (Fase 2): notifica, liga e escala sozinho. */
export async function POST(req: Request) {
  const guard = await exigirSessao();
  if (!guard.ok) return guard.resposta;

  // Permissão por campo, não por papel novo: um ADMIN pode desligar
  // podeAcionar de alguém sem mexer no acesso ao resto do sistema.
  const pessoa = await prisma.pessoa.findUnique({
    where: { id: guard.atual.pessoaId },
    select: { podeAcionar: true },
  });
  if (!pessoa?.podeAcionar) return jsonErro(403, "sem_permissao_para_acionar");

  const body = await lerJson<CorpoAbertura>(req);
  const v = validarAbertura(body);
  if (!v.ok) return jsonErro(422, v.erro);

  const resultado = await escalonamento().abrir({
    severidade: v.dados.severidade,
    titulo: v.dados.titulo,
    descricao: v.dados.descricao,
    origem: "MANUAL",
    abertoPorEmail: guard.atual.email.toLowerCase(),
    abertoPorId: guard.atual.pessoaId,
    desdeQuando: dataValida(v.dados.desdeQuando),
    clienteAfetado: v.dados.clienteAfetado ?? null,
    contexto: v.dados.contexto ?? null,
    alcance: v.dados.alcance ?? null,
    perdaFinanceira: v.dados.perdaFinanceira ?? null,
    comoReproduzir: v.dados.comoReproduzir ?? null,
    jaTentou: v.dados.jaTentou ?? null,
  });

  if (resultado.tipo === "erro") return jsonErro(resultado.status, resultado.erro, resultado.contexto);
  return jsonOk(
    {
      id: resultado.acionamento.id,
      status: resultado.acionamento.status,
      nivelAtual: resultado.acionamento.nivelAtual,
      notificando: resultado.notificando,
      aciona: resultado.aciona,
    },
    201
  );
}

export async function GET(req: Request) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const mes = new URL(req.url).searchParams.get("mes");
  if (!mesValido(mes)) return jsonErro(422, "mes_invalido");

  const acionamentos = await listarAcionamentos(mes);
  return jsonOk(acionamentos);
}
