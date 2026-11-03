import { exigirAdmin } from "@/lib/auth/guards";
import { relatorioDeHoras, relatorioParaCsv } from "@/lib/services/horas";
import { jsonErro, mesValido } from "@/lib/http";

/** Exportação continua funcionando mesmo com o mês fechado. */
export async function GET(req: Request) {
  const guard = await exigirAdmin();
  if (!guard.ok) return guard.resposta;

  const url = new URL(req.url);
  const mes = url.searchParams.get("mes");
  const formato = url.searchParams.get("formato") ?? "csv";
  if (!mesValido(mes)) return jsonErro(422, "mes_invalido");
  if (formato !== "csv") return jsonErro(422, "formato_nao_suportado");

  const relatorio = await relatorioDeHoras(mes);
  const csv = relatorioParaCsv(relatorio);

  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="horas-${mes}.csv"`,
    },
  });
}
