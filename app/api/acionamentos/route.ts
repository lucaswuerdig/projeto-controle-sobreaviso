import { exigirAdmin } from "@/lib/auth/guards";
import { criarAcionamento, listarAcionamentos } from "@/lib/services/acionamentos";
import { dataValida, jsonErro, jsonOk, lerJson, mesValido } from "@/lib/http";

const SEVERIDADES = ["P0", "P1", "P2", "P3"] as const;

export async function POST(req: Request) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const body = await lerJson<{
    turnoId?: string;
    pessoaId?: string;
    severidade?: string;
    titulo?: string;
    descricao?: string | null;
    abertoEm?: string;
    encerradoEm?: string;
  }>(req);
  const abertoEm = dataValida(body?.abertoEm);
  const encerradoEm = dataValida(body?.encerradoEm);
  if (!body?.turnoId || !body.pessoaId || !body.severidade || !body.titulo || !abertoEm || !encerradoEm) {
    return jsonErro(422, "campos_obrigatorios");
  }
  if (!SEVERIDADES.includes(body.severidade as (typeof SEVERIDADES)[number])) {
    return jsonErro(422, "severidade_invalida");
  }

  const resultado = await criarAcionamento({
    turnoId: body.turnoId,
    pessoaId: body.pessoaId,
    severidade: body.severidade as (typeof SEVERIDADES)[number],
    titulo: body.titulo,
    descricao: body.descricao ?? null,
    abertoEm,
    encerradoEm,
  });
  if (resultado.tipo === "erro") {
    return jsonErro(resultado.status, resultado.erro, resultado.contexto);
  }
  return jsonOk(resultado.acionamento, 201);
}

export async function GET(req: Request) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const mes = new URL(req.url).searchParams.get("mes");
  if (!mesValido(mes)) return jsonErro(422, "mes_invalido");

  const acionamentos = await listarAcionamentos(mes);
  return jsonOk(acionamentos);
}
