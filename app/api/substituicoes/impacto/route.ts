import { exigirAdmin } from "@/lib/auth/guards";
import { impactoSubstituicao } from "@/lib/services/substituicoes";
import { dataValida, jsonErro, jsonOk } from "@/lib/http";

/** Prévia de impacto em horas nos dois lados, antes de confirmar. */
export async function GET(req: Request) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const p = new URL(req.url).searchParams;
  const inicio = dataValida(p.get("inicio"));
  const fim = dataValida(p.get("fim"));
  const turnoId = p.get("turnoId");
  const papel = p.get("papel");
  const pessoaSaiuId = p.get("pessoaSaiuId");
  const pessoaEntrouId = p.get("pessoaEntrouId");

  if (!turnoId || !papel || !pessoaSaiuId || !pessoaEntrouId || !inicio || !fim) {
    return jsonErro(422, "campos_obrigatorios");
  }
  if (papel !== "PRIMARIO" && papel !== "SECUNDARIO") return jsonErro(422, "papel_invalido");

  const impacto = await impactoSubstituicao({
    turnoId,
    papel,
    pessoaSaiuId,
    pessoaEntrouId,
    inicio,
    fim,
  });
  return jsonOk(impacto);
}
