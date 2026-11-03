"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Lock, LockOpen } from "lucide-react";
import { api, mensagemDeErro } from "@/lib/ui/api";
import { fmtDataHora, fmtHoras, mesAtual, nomeDoMes, somarMes } from "@/lib/ui/format";

interface LinhaHoras {
  pessoaId: string;
  nome: string;
  email: string;
  regime: string;
  turnos: number;
  horasEspera: number;
  horasAcionado: number;
}

interface RelatorioDto {
  mes: string;
  porRegime: Record<string, LinhaHoras[]>;
  totais: Record<string, { horasEspera: number; horasAcionado: number }>;
}

interface FechamentoDto {
  mes: string;
  status: "ABERTO" | "FECHADO";
  fechadoEm: string | null;
  fechadoPor: { id: string; nome: string } | null;
}

const ROTULO_REGIME: Record<string, string> = {
  COOPERADO: "Cooperado",
  PJ: "PJ",
  CLT: "CLT",
};

export default function HorasClient() {
  const [mes, setMes] = useState(mesAtual());
  const [relatorio, setRelatorio] = useState<RelatorioDto | null>(null);
  const [fechamento, setFechamento] = useState<FechamentoDto | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [confirmandoFechamento, setConfirmandoFechamento] = useState(false);
  const [mutando, setMutando] = useState(false);

  const carregar = useCallback(async () => {
    setErro(null);
    try {
      const [r, f] = await Promise.all([
        api<RelatorioDto>(`/api/horas?mes=${mes}`),
        api<FechamentoDto>(`/api/fechamentos/${mes}`),
      ]);
      setRelatorio(r);
      setFechamento(f);
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  }, [mes]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const fechado = fechamento?.status === "FECHADO";

  const alternarFechamento = async () => {
    setMutando(true);
    setErro(null);
    try {
      await api(`/api/fechamentos/${mes}/${fechado ? "reabrir" : "fechar"}`, { method: "POST" });
      setConfirmandoFechamento(false);
      void carregar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setMutando(false);
    }
  };

  const regimes = ["COOPERADO", "PJ", "CLT"];

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-4">
          <h1 className="titulo-tela">Fechamento de horas</h1>
          <div className="flex items-center gap-1">
            <button
              type="button"
              className="btn-secondary !h-9 !px-2"
              onClick={() => setMes(somarMes(mes, -1))}
              aria-label="Mês anterior"
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <span className="text-sm px-2 min-w-40 text-center">{nomeDoMes(mes)}</span>
            <button
              type="button"
              className="btn-secondary !h-9 !px-2"
              onClick={() => setMes(somarMes(mes, 1))}
              aria-label="Próximo mês"
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="flex gap-2 items-center">
          {/* Exportação continua disponível com o mês fechado */}
          <a href={`/api/horas/export?mes=${mes}&formato=csv`} className="btn-secondary" download>
            <Download size={16} aria-hidden="true" />
            Exportar CSV
          </a>
          <button
            type="button"
            className="btn-primary"
            onClick={() => (fechado ? void alternarFechamento() : setConfirmandoFechamento(true))}
            disabled={mutando}
          >
            {fechado ? (
              <>
                <LockOpen size={16} aria-hidden="true" />
                Reabrir mês
              </>
            ) : (
              <>
                <Lock size={16} aria-hidden="true" />
                Fechar mês
              </>
            )}
          </button>
        </div>
      </header>

      <div className="flex items-center gap-3">
        <span className={`badge ${fechado ? "badge-ambar" : "badge-verde"}`}>
          {fechado ? "Fechado" : "Aberto"}
        </span>
        {fechado && fechamento?.fechadoEm ? (
          <span className="texto-terciario text-sm">
            fechado por {fechamento.fechadoPor?.nome ?? "—"} em {fmtDataHora(fechamento.fechadoEm)}
          </span>
        ) : null}
      </div>

      {erro ? <p className="faixa-erro">{erro}</p> : null}

      {confirmandoFechamento ? (
        <div className="card flex flex-col gap-3" style={{ borderColor: "rgba(245,158,11,.4)" }}>
          <span className="titulo-secao">Fechar {nomeDoMes(mes)}?</span>
          <p className="texto-secundario text-sm">
            Com o mês fechado, substituições, acionamentos e geração de escala que toquem o período
            são recusados. O relatório segue sendo calculado e a exportação continua disponível.
            Somente um administrador reabre.
          </p>
          <div className="flex gap-2">
            <button type="button" className="btn-primary" onClick={() => void alternarFechamento()} disabled={mutando}>
              {mutando ? "Fechando…" : "Fechar mês"}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setConfirmandoFechamento(false)}>
              Cancelar
            </button>
          </div>
        </div>
      ) : null}

      {/* As duas colunas de horas NUNCA são somadas numa terceira. */}
      {regimes.map((regime) => {
        const grupo = relatorio?.porRegime[regime] ?? [];
        const totais = relatorio?.totais[regime];
        return (
          <section key={regime} className="flex flex-col gap-2">
            <span className="titulo-secao">{ROTULO_REGIME[regime]}</span>
            <div className="card !p-0 overflow-x-auto">
              <table className="tabela">
                <thead>
                  <tr>
                    <th>Nome</th>
                    <th>Email</th>
                    <th className="!text-right">Turnos</th>
                    <th className="!text-right">Horas de espera</th>
                    <th className="!text-right">Horas acionadas</th>
                  </tr>
                </thead>
                <tbody>
                  {grupo.map((l) => (
                    <tr key={l.pessoaId}>
                      <td>{l.nome}</td>
                      <td className="texto-secundario">{l.email}</td>
                      <td className="text-right">{l.turnos}</td>
                      <td className="text-right">{fmtHoras(l.horasEspera)}</td>
                      <td className="text-right">{fmtHoras(l.horasAcionado)}</td>
                    </tr>
                  ))}
                  {grupo.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="texto-terciario text-center py-4">
                        Ninguém com horas neste regime no mês.
                      </td>
                    </tr>
                  ) : (
                    <tr>
                      <td className="font-medium" colSpan={3}>
                        Subtotal
                      </td>
                      <td className="text-right font-medium">
                        {fmtHoras(totais?.horasEspera ?? 0)}
                      </td>
                      <td className="text-right font-medium">
                        {fmtHoras(totais?.horasAcionado ?? 0)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}

      <p className="texto-terciario text-sm">
        Horas de espera e horas acionadas têm tratamento contratual diferente e nunca são somadas
        num total único.
      </p>
    </div>
  );
}
