"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { DateTime } from "luxon";
import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { api, mensagemDeErro } from "@/lib/ui/api";
import { fmtDataHora, fmtHoras, mesAtual, nomeDoMes, somarMes, TZ_UI } from "@/lib/ui/format";

interface PessoaRef {
  id: string;
  nome: string;
}

interface SubAplicada {
  id: string;
  papel: "PRIMARIO" | "SECUNDARIO";
  pessoaEntrou: PessoaRef;
  pessoaSaiu: PessoaRef;
  inicio: string;
  fim: string;
}

interface TurnoDto {
  id: string;
  jornada: { id: string; nome: string };
  inicio: string;
  fim: string;
  titularPrimario: PessoaRef;
  titularSecundario: PessoaRef;
  substituicoes: SubAplicada[];
}

interface SubDto {
  id: string;
  papel: "PRIMARIO" | "SECUNDARIO";
  pessoaSaiu: PessoaRef;
  pessoaEntrou: PessoaRef;
  inicio: string;
  fim: string;
  motivo: string;
  observacao: string | null;
  criadoPor: PessoaRef;
  criadoEm: string;
  turno: { id: string; inicio: string; fim: string; jornada: { nome: string } };
}

interface ImpactoDto {
  mes: string;
  saiu: { pessoaId: string; horasAntes: number; horasDepois: number };
  entrou: { pessoaId: string; horasAntes: number; horasDepois: number };
}

const MOTIVOS = [
  { valor: "FERIAS", rotulo: "Férias" },
  { valor: "TROCA", rotulo: "Troca" },
  { valor: "FOLGA", rotulo: "Folga" },
  { valor: "ATESTADO", rotulo: "Atestado" },
  { valor: "OUTRO", rotulo: "Outro" },
];

function paraInputLocal(iso: string): string {
  return DateTime.fromISO(iso, { zone: TZ_UI }).toFormat("yyyy-MM-dd'T'HH:mm");
}

function deInputLocal(valor: string): string | null {
  const d = DateTime.fromFormat(valor, "yyyy-MM-dd'T'HH:mm", { zone: TZ_UI });
  return d.isValid ? (d.toUTC().toISO() as string) : null;
}

export default function SubstituicoesClient() {
  const [mes, setMes] = useState(mesAtual());
  const [turnos, setTurnos] = useState<TurnoDto[]>([]);
  const [historico, setHistorico] = useState<SubDto[]>([]);
  const [pessoas, setPessoas] = useState<PessoaRef[]>([]);
  const [erro, setErro] = useState<string | null>(null);

  // etapas
  const [turnoId, setTurnoId] = useState("");
  const [papel, setPapel] = useState<"PRIMARIO" | "SECUNDARIO">("PRIMARIO");
  const [pessoaEntrouId, setPessoaEntrouId] = useState("");
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [motivo, setMotivo] = useState("FERIAS");
  const [observacao, setObservacao] = useState("");
  const [impacto, setImpacto] = useState<ImpactoDto | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [sucesso, setSucesso] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setErro(null);
    try {
      const inicioMes = DateTime.fromFormat(mes, "yyyy-MM", { zone: TZ_UI }).startOf("month");
      const de = inicioMes.toUTC().toISO();
      const ate = inicioMes.plus({ months: 1 }).toUTC().toISO();
      const [t, h, p] = await Promise.all([
        api<TurnoDto[]>(`/api/escala?de=${de}&ate=${ate}`),
        api<SubDto[]>(`/api/substituicoes?mes=${mes}`),
        api<PessoaRef[]>("/api/pessoas"),
      ]);
      setTurnos(t);
      setHistorico(h);
      setPessoas(p);
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  }, [mes]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const turno = turnos.find((t) => t.id === turnoId) ?? null;

  // quem está efetivamente escalado no papel, no início do intervalo escolhido
  const pessoaSai = useMemo(() => {
    if (!turno) return null;
    const instanteIso = (inicio && deInputLocal(inicio)) || turno.inicio;
    const instante = new Date(instanteIso).getTime();
    let pessoa = papel === "PRIMARIO" ? turno.titularPrimario : turno.titularSecundario;
    for (const s of turno.substituicoes) {
      if (s.papel !== papel) continue;
      const i = new Date(s.inicio).getTime();
      const f = new Date(s.fim).getTime();
      if (i <= instante && instante < f) pessoa = s.pessoaEntrou;
    }
    return pessoa;
  }, [turno, papel, inicio]);

  useEffect(() => {
    if (turno) {
      setInicio(paraInputLocal(turno.inicio));
      setFim(paraInputLocal(turno.fim));
      setImpacto(null);
    }
  }, [turnoId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setImpacto(null);
  }, [papel, pessoaEntrouId, inicio, fim]);

  const prontoParaImpacto =
    turno && pessoaSai && pessoaEntrouId && inicio && fim && pessoaEntrouId !== pessoaSai.id;

  const verImpacto = async () => {
    if (!prontoParaImpacto || !turno || !pessoaSai) return;
    setErro(null);
    try {
      const q = new URLSearchParams({
        turnoId: turno.id,
        papel,
        pessoaSaiuId: pessoaSai.id,
        pessoaEntrouId,
        inicio: deInputLocal(inicio) ?? "",
        fim: deInputLocal(fim) ?? "",
      });
      setImpacto(await api<ImpactoDto>(`/api/substituicoes/impacto?${q}`));
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  };

  const confirmar = async () => {
    if (!turno || !pessoaSai) return;
    setSalvando(true);
    setErro(null);
    setSucesso(null);
    try {
      await api("/api/substituicoes", {
        method: "POST",
        body: JSON.stringify({
          turnoId: turno.id,
          papel,
          pessoaSaiuId: pessoaSai.id,
          pessoaEntrouId,
          inicio: deInputLocal(inicio),
          fim: deInputLocal(fim),
          motivo,
          observacao: observacao || null,
        }),
      });
      setSucesso("Substituição registrada.");
      setTurnoId("");
      setPessoaEntrouId("");
      setObservacao("");
      setImpacto(null);
      void carregar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setSalvando(false);
    }
  };

  const excluir = async (id: string) => {
    setErro(null);
    try {
      await api(`/api/substituicoes/${id}`, { method: "DELETE" });
      void carregar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  };

  const nomePorId = useMemo(() => new Map(pessoas.map((p) => [p.id, p.nome])), [pessoas]);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-center gap-4 flex-wrap">
        <h1 className="titulo-tela">Substituições</h1>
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
      </header>

      {erro ? <p className="faixa-erro">{erro}</p> : null}
      {sucesso ? (
        <p className="faixa-aviso" style={{ color: "var(--c-green)", borderColor: "rgba(46,179,118,.4)", background: "rgba(46,179,118,.08)" }}>
          {sucesso}
        </p>
      ) : null}

      <section className="card flex flex-col gap-4">
        <span className="titulo-secao">Registrar substituição</span>

        {/* 1 — turno */}
        <div>
          <label className="label" htmlFor="s-turno">
            1. Turno
          </label>
          <select
            id="s-turno"
            className="select"
            value={turnoId}
            onChange={(e) => setTurnoId(e.target.value)}
          >
            <option value="">Escolher turno do mês…</option>
            {turnos.map((t) => (
              <option key={t.id} value={t.id}>
                {t.jornada.nome} · {fmtDataHora(t.inicio)} → {fmtDataHora(t.fim)} ·{" "}
                {t.titularPrimario.nome.split(" ")[0]}/{t.titularSecundario.nome.split(" ")[0]}
              </option>
            ))}
          </select>
          {turnos.length === 0 ? (
            <p className="texto-terciario text-sm mt-2">Nenhum turno gerado neste mês.</p>
          ) : null}
        </div>

        {turno ? (
          <>
            {/* 2 — papel */}
            <div>
              <span className="label">2. Papel</span>
              <div className="flex gap-2" role="group" aria-label="Papel">
                {(["PRIMARIO", "SECUNDARIO"] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={papel === p ? "btn-primary" : "btn-secondary"}
                    onClick={() => setPapel(p)}
                    aria-pressed={papel === p}
                  >
                    {p === "PRIMARIO" ? "Primário" : "Secundário"}
                  </button>
                ))}
              </div>
            </div>

            {/* 3 — quem sai */}
            <div>
              <span className="label">3. Quem está escalado</span>
              <p className="text-sm">
                {pessoaSai?.nome}
                <span className="texto-terciario"> — sai neste intervalo</span>
              </p>
            </div>

            {/* 4 — quem entra, intervalo, motivo */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="label" htmlFor="s-entra">
                  4. Quem entra
                </label>
                <select
                  id="s-entra"
                  className="select"
                  value={pessoaEntrouId}
                  onChange={(e) => setPessoaEntrouId(e.target.value)}
                >
                  <option value="">Escolher…</option>
                  {pessoas
                    .filter((p) => p.id !== pessoaSai?.id)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="s-inicio">
                  Início
                </label>
                <input
                  id="s-inicio"
                  type="datetime-local"
                  className="input"
                  value={inicio}
                  onChange={(e) => setInicio(e.target.value)}
                />
              </div>
              <div>
                <label className="label" htmlFor="s-fim">
                  Fim
                </label>
                <input
                  id="s-fim"
                  type="datetime-local"
                  className="input"
                  value={fim}
                  onChange={(e) => setFim(e.target.value)}
                />
              </div>
              <div>
                <label className="label" htmlFor="s-motivo">
                  Motivo
                </label>
                <select
                  id="s-motivo"
                  className="select"
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                >
                  {MOTIVOS.map((m) => (
                    <option key={m.valor} value={m.valor}>
                      {m.rotulo}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="label" htmlFor="s-obs">
                Observação (opcional)
              </label>
              <input
                id="s-obs"
                className="input"
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
              />
            </div>

            {/* 5 — impacto */}
            {!impacto ? (
              <button
                type="button"
                className="btn-secondary self-start"
                onClick={() => void verImpacto()}
                disabled={!prontoParaImpacto}
              >
                5. Ver impacto em horas
              </button>
            ) : (
              <div className="card !p-4" style={{ background: "var(--surface-06)" }}>
                <span className="rotulo">Impacto no mês {nomeDoMes(impacto.mes)}</span>
                <div className="grid gap-3 md:grid-cols-2 mt-2 text-sm">
                  <p>
                    <strong>{nomePorId.get(impacto.saiu.pessoaId) ?? "Quem sai"}</strong>:{" "}
                    {fmtHoras(impacto.saiu.horasAntes)} → {fmtHoras(impacto.saiu.horasDepois)}
                  </p>
                  <p>
                    <strong>{nomePorId.get(impacto.entrou.pessoaId) ?? "Quem entra"}</strong>:{" "}
                    {fmtHoras(impacto.entrou.horasAntes)} → {fmtHoras(impacto.entrou.horasDepois)}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn-primary mt-4"
                  onClick={() => void confirmar()}
                  disabled={salvando}
                >
                  {salvando ? "Registrando…" : "Confirmar substituição"}
                </button>
              </div>
            )}
          </>
        ) : null}
      </section>

      <section className="flex flex-col gap-3">
        <span className="titulo-secao">Histórico do mês</span>
        <div className="card !p-0 overflow-x-auto">
          <table className="tabela">
            <thead>
              <tr>
                <th>Turno</th>
                <th>Papel</th>
                <th>Sai → entra</th>
                <th>Intervalo</th>
                <th>Motivo</th>
                <th>Registrada por</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {historico.map((s) => (
                <tr key={s.id}>
                  <td className="texto-secundario">
                    {s.turno.jornada.nome} · {fmtDataHora(s.turno.inicio)}
                  </td>
                  <td>{s.papel === "PRIMARIO" ? "primário" : "secundário"}</td>
                  <td>
                    {s.pessoaSaiu.nome} → <strong>{s.pessoaEntrou.nome}</strong>
                  </td>
                  <td className="texto-secundario">
                    {fmtDataHora(s.inicio)} a {fmtDataHora(s.fim)}
                  </td>
                  <td>{s.motivo.toLowerCase()}</td>
                  <td className="texto-secundario">
                    {s.criadoPor.nome} · {fmtDataHora(s.criadoEm)}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn-danger !h-8 !px-2"
                      onClick={() => void excluir(s.id)}
                      aria-label="Excluir substituição"
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
              {historico.length === 0 ? (
                <tr>
                  <td colSpan={7} className="texto-terciario text-center py-6">
                    Nenhuma substituição neste mês.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
