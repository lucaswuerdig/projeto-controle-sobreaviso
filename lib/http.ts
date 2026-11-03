import { NextResponse } from "next/server";

/** Formato uniforme de erro: { "erro": "<slug_em_snake_case>", ...contexto }. Nunca stack trace. */
export function jsonErro(
  status: number,
  slug: string,
  contexto: Record<string, unknown> = {}
): NextResponse {
  return NextResponse.json({ erro: slug, ...contexto }, { status });
}

export function jsonOk(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status });
}

/** Lê o corpo JSON com tolerância a corpo vazio/inválido. */
export async function lerJson<T = Record<string, unknown>>(req: Request): Promise<T | null> {
  try {
    return (await req.json()) as T;
  } catch {
    return null;
  }
}

export function dataValida(iso: unknown): Date | null {
  if (typeof iso !== "string" || !iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export const TZ_PADRAO = process.env.DEFAULT_TIMEZONE ?? "America/Sao_Paulo";

export function mesValido(mes: unknown): mes is string {
  return typeof mes === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes);
}
