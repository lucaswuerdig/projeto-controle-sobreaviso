import { prisma } from "@/lib/db";
import { exigirAdmin } from "@/lib/auth/guards";
import { criarSubstituicao } from "@/lib/services/substituicoes";
import { intervaloDoMes } from "@/lib/domain/util";
import { dataValida, jsonErro, jsonOk, lerJson, mesValido, TZ_PADRAO } from "@/lib/http";

const PAPEIS = ["PRIMARIO", "SECUNDARIO"] as const;
const MOTIVOS = ["FERIAS", "TROCA", "FOLGA", "ATESTADO", "OUTRO"] as const;

export async function POST(req: Request) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const body = await lerJson<{
    turnoId?: string;
    papel?: string;
    pessoaSaiuId?: string;
    pessoaEntrouId?: string;
    inicio?: string;
    fim?: string;
    motivo?: string;
    observacao?: string | null;
  }>(req);
  const inicio = dataValida(body?.inicio);
  const fim = dataValida(body?.fim);
  if (
    !body?.turnoId ||
    !body.papel ||
    !body.pessoaSaiuId ||
    !body.pessoaEntrouId ||
    !inicio ||
    !fim ||
    !body.motivo
  ) {
    return jsonErro(422, "campos_obrigatorios");
  }
  if (!PAPEIS.includes(body.papel as (typeof PAPEIS)[number])) return jsonErro(422, "papel_invalido");
  if (!MOTIVOS.includes(body.motivo as (typeof MOTIVOS)[number])) return jsonErro(422, "motivo_invalido");

  const resultado = await criarSubstituicao(
    {
      turnoId: body.turnoId,
      papel: body.papel as (typeof PAPEIS)[number],
      pessoaSaiuId: body.pessoaSaiuId,
      pessoaEntrouId: body.pessoaEntrouId,
      inicio,
      fim,
      motivo: body.motivo as (typeof MOTIVOS)[number],
      observacao: body.observacao ?? null,
    },
    guard.atual.pessoaId
  );
  if (resultado.tipo === "erro") {
    return jsonErro(resultado.status, resultado.erro, resultado.contexto);
  }
  return jsonOk(resultado.substituicao, 201);
}

export async function GET(req: Request) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const mes = new URL(req.url).searchParams.get("mes");
  if (!mesValido(mes)) return jsonErro(422, "mes_invalido");

  const bounds = intervaloDoMes(mes, TZ_PADRAO);
  const substituicoes = await prisma.substituicao.findMany({
    where: { inicio: { lt: bounds.fim }, fim: { gt: bounds.inicio } },
    orderBy: { inicio: "asc" },
    include: {
      pessoaSaiu: { select: { id: true, nome: true } },
      pessoaEntrou: { select: { id: true, nome: true } },
      criadoPor: { select: { id: true, nome: true } },
      turno: {
        select: {
          id: true,
          inicio: true,
          fim: true,
          jornada: { select: { id: true, nome: true } },
        },
      },
    },
  });
  return jsonOk(substituicoes);
}
