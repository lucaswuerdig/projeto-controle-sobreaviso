"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { api, mensagemDeErro } from "@/lib/ui/api";
import { fmtHoras } from "@/lib/ui/format";

interface RegraDto {
  id?: string;
  diasSemana: number[];
  horaInicio: string;
  horaFim: string;
}

interface JornadaDto {
  id: string;
  nome: string;
  timezone: string;
  handoffDiaSemana: number;
  handoffHora: string;
  ativo: boolean;
  regras: RegraDto[];
}

const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

function minutos(hora: string): number {
  const [h, m] = hora.split(":").map(Number);
  return h * 60 + m;
}

/** Total de horas por turno a partir das regras — "23:59" fecha o dia (conta como 24:00). */
function horasPorTurno(regras: RegraDto[]): number {
  let total = 0;
  for (const r of regras) {
    if (!r.horaInicio || !r.horaFim || r.diasSemana.length === 0) continue;
    const fim = r.horaFim === "23:59" ? 24 * 60 : minutos(r.horaFim);
    const duracao = fim - minutos(r.horaInicio);
    if (duracao > 0) total += (duracao / 60) * r.diasSemana.length;
  }
  return Math.round(total * 100) / 100;
}

function previaTextual(regras: RegraDto[]): string[] {
  return regras
    .filter((r) => r.diasSemana.length > 0 && r.horaInicio && r.horaFim)
    .map(
      (r) =>
        `${[...r.diasSemana].sort((a, b) => a - b).map((d) => DIAS[d]).join(", ")} das ${r.horaInicio} às ${r.horaFim}`
    );
}

const REGRA_VAZIA: RegraDto = { diasSemana: [], horaInicio: "19:00", horaFim: "23:00" };

export default function JornadasClient() {
  const [jornadas, setJornadas] = useState<JornadaDto[]>([]);
  const [editando, setEditando] = useState<JornadaDto | "nova" | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      setJornadas(await api<JornadaDto[]>("/api/jornadas"));
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-center justify-between">
        <h1 className="titulo-tela">Jornadas</h1>
        {!editando ? (
          <button type="button" className="btn-primary" onClick={() => setEditando("nova")}>
            <Plus size={16} aria-hidden="true" />
            Nova jornada
          </button>
        ) : null}
      </header>

      {erro ? <p className="faixa-erro">{erro}</p> : null}

      {editando ? (
        <FormJornada
          existente={editando === "nova" ? null : editando}
          aoCancelar={() => setEditando(null)}
          aoSalvar={() => {
            setEditando(null);
            void carregar();
          }}
        />
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        {jornadas.map((j) => (
          <div key={j.id} className="card flex flex-col gap-3">
            <div className="flex items-start justify-between">
              <div>
                <span className="titulo-secao">{j.nome}</span>
                <span className="block texto-terciario text-sm mt-1">
                  handoff {DIAS[j.handoffDiaSemana]} {j.handoffHora} · {j.timezone}
                </span>
              </div>
              <span className={`badge ${j.ativo ? "badge-verde" : ""}`}>
                {j.ativo ? "ativa" : "inativa"}
              </span>
            </div>
            <div>
              <span className="rotulo">Cobertura</span>
              <ul className="mt-1 text-sm texto-secundario flex flex-col gap-1">
                {previaTextual(j.regras).map((linha, i) => (
                  <li key={i}>{linha}</li>
                ))}
              </ul>
            </div>
            <span className="texto-secundario text-sm">
              Total por turno: <strong>{fmtHoras(horasPorTurno(j.regras))}</strong>
            </span>
            <button type="button" className="btn-secondary self-start" onClick={() => setEditando(j)}>
              Editar
            </button>
          </div>
        ))}
        {jornadas.length === 0 && !editando ? (
          <p className="texto-secundario">Nenhuma jornada cadastrada.</p>
        ) : null}
      </div>
    </div>
  );
}

function FormJornada({
  existente,
  aoCancelar,
  aoSalvar,
}: {
  existente: JornadaDto | null;
  aoCancelar: () => void;
  aoSalvar: () => void;
}) {
  const [nome, setNome] = useState(existente?.nome ?? "");
  const [timezone, setTimezone] = useState(existente?.timezone ?? "America/Sao_Paulo");
  const [handoffDiaSemana, setHandoffDiaSemana] = useState(existente?.handoffDiaSemana ?? 1);
  const [handoffHora, setHandoffHora] = useState(existente?.handoffHora ?? "09:00");
  const [regras, setRegras] = useState<RegraDto[]>(
    existente?.regras.map((r) => ({ ...r })) ?? [{ ...REGRA_VAZIA }]
  );
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const total = useMemo(() => horasPorTurno(regras), [regras]);
  const previa = useMemo(() => previaTextual(regras), [regras]);

  const mudarRegra = (i: number, patch: Partial<RegraDto>) => {
    setRegras((atual) => atual.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  };

  const alternarDia = (i: number, dia: number) => {
    setRegras((atual) =>
      atual.map((r, j) =>
        j === i
          ? {
              ...r,
              diasSemana: r.diasSemana.includes(dia)
                ? r.diasSemana.filter((d) => d !== dia)
                : [...r.diasSemana, dia],
            }
          : r
      )
    );
  };

  const salvar = async () => {
    setErro(null);
    if (!nome) {
      setErro("Informe o nome da jornada.");
      return;
    }
    for (const r of regras) {
      if (r.diasSemana.length === 0 || !r.horaInicio || !r.horaFim) {
        setErro("Cada regra precisa de pelo menos um dia e dois horários.");
        return;
      }
      if (r.horaFim <= r.horaInicio) {
        setErro("A hora final precisa ser posterior à inicial na mesma regra.");
        return;
      }
    }
    setSalvando(true);
    try {
      let id = existente?.id;
      const corpo = { nome, timezone, handoffDiaSemana, handoffHora };
      if (id) {
        await api(`/api/jornadas/${id}`, { method: "PATCH", body: JSON.stringify(corpo) });
      } else {
        const criada = await api<JornadaDto>("/api/jornadas", {
          method: "POST",
          body: JSON.stringify(corpo),
        });
        id = criada.id;
      }
      await api(`/api/jornadas/${id}/regras`, {
        method: "PUT",
        body: JSON.stringify({
          regras: regras.map((r) => ({
            diasSemana: r.diasSemana,
            horaInicio: r.horaInicio,
            horaFim: r.horaFim,
          })),
        }),
      });
      aoSalvar();
    } catch (e) {
      setErro(mensagemDeErro(e));
      setSalvando(false);
    }
  };

  return (
    <div className="card flex flex-col gap-4">
      <span className="titulo-secao">{existente ? `Editar ${existente.nome}` : "Nova jornada"}</span>
      {erro ? <p className="faixa-erro">{erro}</p> : null}

      <div className="grid gap-4 md:grid-cols-4">
        <div>
          <label className="label" htmlFor="j-nome">
            Nome
          </label>
          <input
            id="j-nome"
            className="input"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Ex.: Semana"
          />
        </div>
        <div>
          <label className="label" htmlFor="j-tz">
            Timezone
          </label>
          <input
            id="j-tz"
            className="input"
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="j-dia">
            Handoff — dia
          </label>
          <select
            id="j-dia"
            className="select"
            value={handoffDiaSemana}
            onChange={(e) => setHandoffDiaSemana(Number(e.target.value))}
          >
            {DIAS.map((d, i) => (
              <option key={i} value={i}>
                {d}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="j-hora">
            Handoff — hora
          </label>
          <input
            id="j-hora"
            type="time"
            className="input"
            value={handoffHora}
            onChange={(e) => setHandoffHora(e.target.value)}
          />
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <span className="rotulo">Regras de cobertura</span>
        {regras.map((r, i) => (
          <div key={i} className="flex flex-wrap items-center gap-3">
            <div className="flex gap-1" role="group" aria-label={`Dias da regra ${i + 1}`}>
              {DIAS.map((d, dia) => (
                <button
                  key={dia}
                  type="button"
                  onClick={() => alternarDia(i, dia)}
                  className="text-xs rounded-lg px-2"
                  style={{
                    minHeight: 44,
                    minWidth: 44,
                    border: "0.5px solid var(--border-12)",
                    background: r.diasSemana.includes(dia) ? "var(--surface-08)" : "transparent",
                    color: r.diasSemana.includes(dia)
                      ? "var(--text-primary)"
                      : "var(--text-tertiary)",
                    fontWeight: r.diasSemana.includes(dia) ? 600 : 400,
                  }}
                  aria-pressed={r.diasSemana.includes(dia)}
                >
                  {d}
                </button>
              ))}
            </div>
            <input
              type="time"
              className="input !w-32"
              value={r.horaInicio}
              onChange={(e) => mudarRegra(i, { horaInicio: e.target.value })}
              aria-label={`Hora inicial da regra ${i + 1}`}
            />
            <span className="texto-terciario">às</span>
            <input
              type="time"
              className="input !w-32"
              value={r.horaFim}
              onChange={(e) => mudarRegra(i, { horaFim: e.target.value })}
              aria-label={`Hora final da regra ${i + 1}`}
            />
            <button
              type="button"
              className="btn-danger !h-9 !px-2"
              onClick={() => setRegras((atual) => atual.filter((_, j) => j !== i))}
              disabled={regras.length === 1}
              aria-label={`Remover regra ${i + 1}`}
            >
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn-secondary self-start"
          onClick={() => setRegras((atual) => [...atual, { ...REGRA_VAZIA }])}
        >
          <Plus size={14} aria-hidden="true" />
          Adicionar regra
        </button>
        <p className="texto-terciario text-xs">
          Uma janela que atravessa dias vira várias regras — 23:59 seguido de 00:00 do dia seguinte
          é unido num único turno na geração.
        </p>
      </div>

      <div className="card !p-4" style={{ background: "var(--surface-06)" }}>
        <span className="rotulo">Resultado</span>
        <p className="mt-2">
          Total por turno: <strong>{fmtHoras(total)}</strong>
        </p>
        <ul className="texto-secundario text-sm mt-1 flex flex-col gap-1">
          {previa.map((linha, i) => (
            <li key={i}>{linha}</li>
          ))}
        </ul>
      </div>

      <div className="flex gap-2">
        <button type="button" className="btn-primary" onClick={() => void salvar()} disabled={salvando}>
          {salvando ? "Salvando…" : "Salvar jornada"}
        </button>
        <button type="button" className="btn-secondary" onClick={aoCancelar}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
