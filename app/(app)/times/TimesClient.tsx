"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Plus, UserMinus } from "lucide-react";
import { api, mensagemDeErro } from "@/lib/ui/api";

interface PessoaRef {
  id: string;
  nome: string;
  email?: string;
}

interface DuplaDto {
  id: string;
  ordem: number;
  ativo: boolean;
  primario: PessoaRef;
  secundario: PessoaRef;
}

interface TimeDto {
  id: string;
  nome: string;
  ativo: boolean;
  membros: Array<{ pessoaId: string; pessoa: PessoaRef }>;
  duplas: DuplaDto[];
}

interface JornadaDto {
  id: string;
  nome: string;
  ativo: boolean;
  rodizios: Array<{ id: string; timeId: string; offset: number }>;
}

export default function TimesClient() {
  const [times, setTimes] = useState<TimeDto[]>([]);
  const [jornadas, setJornadas] = useState<JornadaDto[]>([]);
  const [pessoas, setPessoas] = useState<PessoaRef[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [nomeNovoTime, setNomeNovoTime] = useState("");

  const carregar = useCallback(async () => {
    setErro(null);
    try {
      const [t, j, p] = await Promise.all([
        api<TimeDto[]>("/api/times"),
        api<JornadaDto[]>("/api/jornadas"),
        api<PessoaRef[]>("/api/pessoas"),
      ]);
      setTimes(t);
      setJornadas(j);
      setPessoas(p);
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const criarTime = async () => {
    if (!nomeNovoTime) return;
    try {
      await api("/api/times", { method: "POST", body: JSON.stringify({ nome: nomeNovoTime }) });
      setNomeNovoTime("");
      void carregar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="titulo-tela">Times e duplas</h1>
        <div className="flex gap-2">
          <input
            className="input !w-56"
            placeholder="Nome do novo time"
            value={nomeNovoTime}
            onChange={(e) => setNomeNovoTime(e.target.value)}
            aria-label="Nome do novo time"
          />
          <button type="button" className="btn-primary" onClick={() => void criarTime()} disabled={!nomeNovoTime}>
            <Plus size={16} aria-hidden="true" />
            Criar time
          </button>
        </div>
      </header>

      {erro ? <p className="faixa-erro">{erro}</p> : null}

      {times.map((time) => (
        <CartaoTime
          key={time.id}
          time={time}
          jornadas={jornadas}
          pessoas={pessoas}
          aoMudar={() => void carregar()}
          aoErro={setErro}
        />
      ))}
      {times.length === 0 ? <p className="texto-secundario">Nenhum time cadastrado.</p> : null}
    </div>
  );
}

function CartaoTime({
  time,
  jornadas,
  pessoas,
  aoMudar,
  aoErro,
}: {
  time: TimeDto;
  jornadas: JornadaDto[];
  pessoas: PessoaRef[];
  aoMudar: () => void;
  aoErro: (msg: string | null) => void;
}) {
  const [novoMembro, setNovoMembro] = useState("");
  const [novoPrimario, setNovoPrimario] = useState("");
  const [novoSecundario, setNovoSecundario] = useState("");

  const chamar = async (fn: () => Promise<unknown>) => {
    aoErro(null);
    try {
      await fn();
      aoMudar();
    } catch (e) {
      aoErro(mensagemDeErro(e));
    }
  };

  const mover = (dupla: DuplaDto, direcao: -1 | 1) => {
    const ordenadas = [...time.duplas].sort((a, b) => a.ordem - b.ordem);
    const i = ordenadas.findIndex((d) => d.id === dupla.id);
    const j = i + direcao;
    if (j < 0 || j >= ordenadas.length) return;
    const outra = ordenadas[j];
    void chamar(async () => {
      await api(`/api/duplas/${dupla.id}`, {
        method: "PATCH",
        body: JSON.stringify({ ordem: outra.ordem }),
      });
      await api(`/api/duplas/${outra.id}`, {
        method: "PATCH",
        body: JSON.stringify({ ordem: dupla.ordem }),
      });
    });
  };

  const duplasAtivas = useMemo(
    () => [...time.duplas].filter((d) => d.ativo).sort((a, b) => a.ordem - b.ordem),
    [time.duplas]
  );

  const membrosIds = new Set(time.membros.map((m) => m.pessoaId));
  const candidatos = pessoas.filter((p) => !membrosIds.has(p.id));

  return (
    <section className="card flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <span className="titulo-secao">{time.nome}</span>
        <span className={`badge ${time.ativo ? "badge-verde" : ""}`}>
          {time.ativo ? "ativo" : "inativo"}
        </span>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* membros */}
        <div className="flex flex-col gap-3">
          <span className="rotulo">Membros</span>
          <ul className="flex flex-col">
            {time.membros.map((m) => (
              <li
                key={m.pessoaId}
                className="flex items-center justify-between py-2 text-sm"
                style={{ borderBottom: "0.5px solid rgba(255,255,255,.05)" }}
              >
                <span>
                  {m.pessoa.nome}
                  {m.pessoa.email ? (
                    <span className="texto-terciario"> · {m.pessoa.email}</span>
                  ) : null}
                </span>
                <button
                  type="button"
                  className="btn-danger !h-8 !px-2"
                  onClick={() =>
                    void chamar(() =>
                      api(`/api/times/${time.id}/membros?pessoaId=${m.pessoaId}`, {
                        method: "DELETE",
                      })
                    )
                  }
                  aria-label={`Remover ${m.pessoa.nome} do time`}
                >
                  <UserMinus size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <select
              className="select"
              value={novoMembro}
              onChange={(e) => setNovoMembro(e.target.value)}
              aria-label="Pessoa para adicionar ao time"
            >
              <option value="">Adicionar pessoa…</option>
              {candidatos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn-secondary"
              disabled={!novoMembro}
              onClick={() =>
                void chamar(() =>
                  api(`/api/times/${time.id}/membros`, {
                    method: "POST",
                    body: JSON.stringify({ pessoaId: novoMembro }),
                  })
                ).then(() => setNovoMembro(""))
              }
            >
              Adicionar
            </button>
          </div>
        </div>

        {/* duplas */}
        <div className="flex flex-col gap-3">
          <span className="rotulo">Duplas — a ordem é o rodízio</span>
          <ul className="flex flex-col">
            {[...time.duplas]
              .sort((a, b) => a.ordem - b.ordem)
              .map((d, i, lista) => (
                <li
                  key={d.id}
                  className="flex items-center justify-between py-2 text-sm gap-2"
                  style={{ borderBottom: "0.5px solid rgba(255,255,255,.05)", opacity: d.ativo ? 1 : 0.5 }}
                >
                  <span>
                    <span className="texto-terciario mr-2">{d.ordem}.</span>
                    {d.primario.nome} <span className="texto-terciario">(primário)</span> ·{" "}
                    {d.secundario.nome} <span className="texto-terciario">(secundário)</span>
                    {!d.ativo ? <span className="badge ml-2">inativa</span> : null}
                  </span>
                  <span className="flex gap-1">
                    <button
                      type="button"
                      className="btn-secondary !h-8 !px-2"
                      onClick={() => mover(d, -1)}
                      disabled={i === 0}
                      aria-label="Subir dupla"
                    >
                      <ArrowUp size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="btn-secondary !h-8 !px-2"
                      onClick={() => mover(d, 1)}
                      disabled={i === lista.length - 1}
                      aria-label="Descer dupla"
                    >
                      <ArrowDown size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="btn-secondary !h-8 text-xs"
                      onClick={() =>
                        void chamar(() =>
                          api(`/api/duplas/${d.id}`, {
                            method: "PATCH",
                            body: JSON.stringify({ ativo: !d.ativo }),
                          })
                        )
                      }
                    >
                      {d.ativo ? "Desativar" : "Ativar"}
                    </button>
                  </span>
                </li>
              ))}
          </ul>
          <div className="flex gap-2 flex-wrap">
            <select
              className="select !w-48"
              value={novoPrimario}
              onChange={(e) => setNovoPrimario(e.target.value)}
              aria-label="Primário da nova dupla"
            >
              <option value="">Primário…</option>
              {time.membros.map((m) => (
                <option key={m.pessoaId} value={m.pessoaId}>
                  {m.pessoa.nome}
                </option>
              ))}
            </select>
            <select
              className="select !w-48"
              value={novoSecundario}
              onChange={(e) => setNovoSecundario(e.target.value)}
              aria-label="Secundário da nova dupla"
            >
              <option value="">Secundário…</option>
              {time.membros.map((m) => (
                <option key={m.pessoaId} value={m.pessoaId}>
                  {m.pessoa.nome}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn-secondary"
              disabled={!novoPrimario || !novoSecundario || novoPrimario === novoSecundario}
              onClick={() =>
                void chamar(() =>
                  api("/api/duplas", {
                    method: "POST",
                    body: JSON.stringify({
                      timeId: time.id,
                      ordem: (Math.max(0, ...time.duplas.map((d) => d.ordem)) || 0) + 1,
                      primarioId: novoPrimario,
                      secundarioId: novoSecundario,
                    }),
                  })
                ).then(() => {
                  setNovoPrimario("");
                  setNovoSecundario("");
                })
              }
            >
              <Plus size={14} aria-hidden="true" />
              Nova dupla
            </button>
          </div>
        </div>
      </div>

      {/* offsets por jornada + prévia do rodízio */}
      <div className="flex flex-col gap-3">
        <span className="rotulo">Rodízio por jornada</span>
        <p className="texto-terciario text-sm">
          O offset desloca a posição inicial do rodízio. Com 5 duplas, offset 2 impede que a mesma
          dupla pegue as noites de semana e o fim de semana seguinte.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          {jornadas
            .filter((j) => j.ativo)
            .map((j) => (
              <OffsetJornada
                key={j.id}
                jornada={j}
                time={time}
                duplasAtivas={duplasAtivas}
                aoMudar={aoMudar}
                aoErro={aoErro}
              />
            ))}
        </div>
      </div>
    </section>
  );
}

function OffsetJornada({
  jornada,
  time,
  duplasAtivas,
  aoMudar,
  aoErro,
}: {
  jornada: JornadaDto;
  time: TimeDto;
  duplasAtivas: DuplaDto[];
  aoMudar: () => void;
  aoErro: (msg: string | null) => void;
}) {
  const rodizio = jornada.rodizios.find((r) => r.timeId === time.id);
  const [offset, setOffset] = useState(rodizio?.offset ?? 0);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    setOffset(rodizio?.offset ?? 0);
  }, [rodizio?.offset]);

  const salvar = async () => {
    setSalvando(true);
    aoErro(null);
    try {
      await api(`/api/jornadas/${jornada.id}/rodizio`, {
        method: "PUT",
        body: JSON.stringify({ timeId: time.id, offset }),
      });
      aoMudar();
    } catch (e) {
      aoErro(mensagemDeErro(e));
    } finally {
      setSalvando(false);
    }
  };

  const rodadas = useMemo(() => {
    if (duplasAtivas.length === 0) return [];
    return Array.from({ length: 5 }, (_, i) => duplasAtivas[(i + offset) % duplasAtivas.length]);
  }, [duplasAtivas, offset]);

  return (
    <div className="card !p-4" style={{ background: "var(--surface-06)" }}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-sm">{jornada.nome}</span>
        <span className="flex items-center gap-2">
          <label className="texto-terciario text-xs" htmlFor={`offset-${jornada.id}`}>
            offset
          </label>
          <input
            id={`offset-${jornada.id}`}
            type="number"
            min={0}
            className="input !w-20 !h-9"
            value={offset}
            onChange={(e) => setOffset(Math.max(0, Number(e.target.value)))}
          />
          <button
            type="button"
            className="btn-secondary !h-9"
            onClick={() => void salvar()}
            disabled={salvando || offset === (rodizio?.offset ?? 0)}
          >
            Salvar
          </button>
        </span>
      </div>
      <div className="mt-3">
        <span className="rotulo">Próximas 5 rodadas</span>
        <ol className="mt-1 text-sm texto-secundario flex flex-col gap-1">
          {rodadas.map((d, i) => (
            <li key={i}>
              {i + 1}ª — {d.primario.nome.split(" ")[0]} / {d.secundario.nome.split(" ")[0]}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
