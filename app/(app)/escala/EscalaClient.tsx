"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { DateTime } from "luxon";
import {
  AlertTriangle,
  BellRing,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Lock,
  Repeat,
  X,
} from "lucide-react";
import { api, mensagemDeErro } from "@/lib/ui/api";
import { fmtHoras, fmtDataHora, mesAtual, nomeDoMes, somarMes, TZ_UI } from "@/lib/ui/format";

interface PessoaRef {
  id: string;
  nome: string;
}

interface SubstituicaoDto {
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
}

interface TurnoDto {
  id: string;
  jornada: { id: string; nome: string };
  inicio: string;
  fim: string;
  status: string;
  primario: PessoaRef;
  secundario: PessoaRef;
  titularPrimario: PessoaRef;
  titularSecundario: PessoaRef;
  substituicoes: SubstituicaoDto[];
}

interface PlantaoDto {
  cobertura: {
    primario: PessoaRef;
    secundario: PessoaRef;
    turno: { id: string; jornada: { id: string; nome: string }; inicio: string; fim: string };
  } | null;
}

interface FechamentoDto {
  mes: string;
  status: "ABERTO" | "FECHADO";
  fechadoEm: string | null;
  fechadoPor: PessoaRef | null;
}

interface AcionamentoDto {
  id: string;
  turnoId: string;
  severidade: string;
  titulo: string;
  descricao: string | null;
  abertoEm: string;
  encerradoEm: string | null;
  pessoa: PessoaRef | null;
}

interface JornadaDto {
  id: string;
  nome: string;
  ativo: boolean;
}

interface PreviewDto {
  mes: string;
  turnos: Array<{
    jornadaId: string;
    ordemDupla?: number;
    primarioNome: string;
    secundarioNome: string;
    inicio: string;
    fim: string;
  }>;
  avisos: Array<{ mensagem: string }>;
  conflitos: Array<{ turnoExistenteId?: string; inicio: string; fim: string }>;
}

function classeDaJornada(nome: string): string {
  return /fim|fds|final/i.test(nome) ? "turno-fds" : "turno-semana";
}

function rotuloDoDia(turno: TurnoDto, dia: DateTime): string {
  const inicio = DateTime.fromISO(turno.inicio, { zone: TZ_UI });
  const fim = DateTime.fromISO(turno.fim, { zone: TZ_UI });
  const comecaHoje = inicio.hasSame(dia, "day");
  const terminaHoje = fim.hasSame(dia, "day");
  if (comecaHoje && terminaHoje) return `${inicio.toFormat("HH'h'mm")}–${fim.toFormat("HH'h'mm")}`;
  if (comecaHoje) return `a partir das ${inicio.toFormat("HH'h'")}`;
  if (terminaHoje) return `até ${fim.toFormat("H'h'")}`;
  return "dia inteiro";
}

export default function EscalaClient({ papel }: { papel: "ADMIN" | "MEMBER" }) {
  const admin = papel === "ADMIN";
  const [mes, setMes] = useState(mesAtual());
  const [turnos, setTurnos] = useState<TurnoDto[]>([]);
  const [plantao, setPlantao] = useState<PlantaoDto | null>(null);
  const [fechamento, setFechamento] = useState<FechamentoDto | null>(null);
  const [acionamentos, setAcionamentos] = useState<AcionamentoDto[]>([]);
  const [jornadas, setJornadas] = useState<JornadaDto[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);

  const [turnoAberto, setTurnoAberto] = useState<TurnoDto | null>(null);
  const [previewAberto, setPreviewAberto] = useState(false);

  const inicioMes = DateTime.fromFormat(mes, "yyyy-MM", { zone: TZ_UI }).startOf("month");
  const fimMes = inicioMes.plus({ months: 1 });

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const de = inicioMes.toUTC().toISO();
      const ate = fimMes.toUTC().toISO();
      const [listaTurnos, agora, listaJornadas] = await Promise.all([
        api<TurnoDto[]>(`/api/escala?de=${de}&ate=${ate}`),
        api<PlantaoDto>("/api/plantao/agora"),
        api<JornadaDto[]>("/api/jornadas"),
      ]);
      setTurnos(listaTurnos);
      setPlantao(agora);
      setJornadas(listaJornadas);
      if (admin) {
        const [f, a] = await Promise.all([
          api<FechamentoDto>(`/api/fechamentos/${mes}`),
          api<AcionamentoDto[]>(`/api/acionamentos?mes=${mes}`),
        ]);
        setFechamento(f);
        setAcionamentos(a);
      }
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setCarregando(false);
    }
  }, [mes, admin]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const mesFechado = fechamento?.status === "FECHADO";

  // Semanas do calendário (domingo → sábado)
  const semanas = useMemo(() => {
    const primeira = inicioMes.minus({ days: inicioMes.weekday % 7 });
    const resultado: DateTime[][] = [];
    let cursor = primeira;
    while (cursor < fimMes) {
      const semana: DateTime[] = [];
      for (let i = 0; i < 7; i++) {
        semana.push(cursor);
        cursor = cursor.plus({ days: 1 });
      }
      resultado.push(semana);
    }
    return resultado;
  }, [mes]); // eslint-disable-line react-hooks/exhaustive-deps

  const turnosDoDia = useCallback(
    (dia: DateTime): TurnoDto[] => {
      const inicioDia = dia.startOf("day");
      const fimDia = inicioDia.plus({ days: 1 });
      return turnos.filter((t) => {
        const i = DateTime.fromISO(t.inicio, { zone: TZ_UI });
        const f = DateTime.fromISO(t.fim, { zone: TZ_UI });
        return i < fimDia && f > inicioDia;
      });
    },
    [turnos]
  );

  const temEscalaNoMes = turnos.length > 0;
  const diasDoMes = useMemo(() => {
    const dias: DateTime[] = [];
    let cursor = inicioMes;
    while (cursor < fimMes) {
      dias.push(cursor);
      cursor = cursor.plus({ days: 1 });
    }
    return dias;
  }, [mes]); // eslint-disable-line react-hooks/exhaustive-deps

  const diasSemCobertura = useMemo(
    () => (temEscalaNoMes ? diasDoMes.filter((d) => turnosDoDia(d).length === 0) : []),
    [diasDoMes, turnosDoDia, temEscalaNoMes]
  );

  const percentualCobertura = temEscalaNoMes
    ? Math.round(((diasDoMes.length - diasSemCobertura.length) / diasDoMes.length) * 100)
    : 0;

  const metaAcionamentos = turnos.length * 2;

  const temJornada = jornadas.length > 0;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-4">
          <h1 className="titulo-tela">Escala</h1>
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
        {admin ? (
          <div className="flex gap-2">
            <Link href="/substituicoes" className="btn-secondary">
              <Repeat size={16} aria-hidden="true" />
              Substituir alguém
            </Link>
            <button
              type="button"
              className="btn-primary"
              onClick={() => setPreviewAberto(true)}
              disabled={!temJornada || mesFechado}
            >
              <CalendarPlus size={16} aria-hidden="true" />
              Gerar escala do mês
            </button>
          </div>
        ) : null}
      </header>

      {mesFechado ? (
        <p className="faixa-aviso flex items-center gap-2">
          <Lock size={16} aria-hidden="true" />
          Mês fechado{fechamento?.fechadoPor ? ` por ${fechamento.fechadoPor.nome}` : ""}
          {fechamento?.fechadoEm ? ` em ${fmtDataHora(fechamento.fechadoEm)}` : ""}. As ações de
          escrita estão desabilitadas.
        </p>
      ) : null}

      {erro ? <p className="faixa-erro">{erro}</p> : null}

      <section className="grid gap-4 md:grid-cols-3">
        <div className="card">
          <span className="rotulo">De sobreaviso agora</span>
          {plantao?.cobertura ? (
            <div className="mt-3 flex flex-col gap-1">
              <span className="text-base font-medium">
                {plantao.cobertura.primario.nome}
                <span className="texto-terciario text-sm"> · primário</span>
              </span>
              <span className="text-base">
                {plantao.cobertura.secundario.nome}
                <span className="texto-terciario text-sm"> · secundário</span>
              </span>
              <span className="texto-secundario text-sm mt-1">
                {plantao.cobertura.turno.jornada.nome} · termina{" "}
                {fmtDataHora(plantao.cobertura.turno.fim)}
              </span>
            </div>
          ) : (
            <p className="texto-secundario mt-3">Fora de janela de sobreaviso</p>
          )}
        </div>
        {admin ? (
          <div className="card">
            <span className="rotulo">Acionamentos no mês</span>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="numero-grande">{acionamentos.length}</span>
              <span className="texto-terciario text-sm">
                meta ≤ {metaAcionamentos} ({turnos.length} turnos × 2)
              </span>
            </div>
          </div>
        ) : null}
        <div className="card">
          <span className="rotulo">Cobertura do mês</span>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="numero-grande">{temEscalaNoMes ? `${percentualCobertura}%` : "—"}</span>
            {diasSemCobertura.length > 0 ? (
              <span className="text-sm" style={{ color: "var(--c-red)" }}>
                {diasSemCobertura.length} dia(s) sem dupla
              </span>
            ) : null}
          </div>
        </div>
      </section>

      {!temJornada && !carregando ? (
        <div className="card text-center py-10">
          <p className="texto-secundario">
            Nenhuma jornada cadastrada. A escala é gerada a partir de jornadas e rodízio.
          </p>
          {admin ? (
            <Link href="/jornadas" className="btn-secondary mt-4 inline-flex">
              Criar a primeira jornada
            </Link>
          ) : null}
        </div>
      ) : (
        <section className="card !p-0 overflow-hidden">
          <div
            className="grid grid-cols-7 text-center"
            style={{ borderBottom: "0.5px solid var(--border-12)" }}
          >
            {["dom", "seg", "ter", "qua", "qui", "sex", "sáb"].map((d) => (
              <span key={d} className="rotulo py-3">
                {d}
              </span>
            ))}
          </div>
          {semanas.map((semana, i) => (
            <div
              key={i}
              className="grid grid-cols-7"
              style={{ borderBottom: "0.5px solid var(--border-08)" }}
            >
              {semana.map((dia) => {
                const dentroDoMes = dia >= inicioMes && dia < fimMes;
                const doDia = dentroDoMes ? turnosDoDia(dia) : [];
                const semDupla = dentroDoMes && temEscalaNoMes && doDia.length === 0;
                const hoje = dia.hasSame(DateTime.now().setZone(TZ_UI), "day");
                return (
                  <div
                    key={dia.toISODate()}
                    className="min-h-28 p-1.5 flex flex-col gap-1"
                    style={{
                      borderRight: "0.5px solid var(--border-08)",
                      opacity: dentroDoMes ? 1 : 0.3,
                    }}
                  >
                    <span
                      className="text-xs px-1 self-start rounded-full"
                      style={
                        hoje
                          ? {
                              color: "var(--c-purple-soft)",
                              boxShadow: "0 0 20px rgba(155,106,250,.25)",
                              fontWeight: 600,
                            }
                          : { color: "var(--text-tertiary)" }
                      }
                    >
                      {dia.day}
                    </span>
                    {semDupla ? (
                      <span className="dia-sem-dupla rounded-lg text-xs px-2 py-1 text-center">
                        sem dupla
                      </span>
                    ) : null}
                    {doDia.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setTurnoAberto(t)}
                        className={`${classeDaJornada(t.jornada.nome)} rounded-lg px-2 py-1 text-left text-xs cursor-pointer`}
                        style={{ minHeight: 44 }}
                      >
                        <span className="block font-medium truncate">
                          {t.primario.nome.split(" ")[0]} / {t.secundario.nome.split(" ")[0]}
                        </span>
                        <span className="block texto-secundario">{rotuloDoDia(t, dia)}</span>
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          ))}
        </section>
      )}

      {turnoAberto ? (
        <PainelTurno
          turno={turnoAberto}
          admin={admin}
          mesFechado={Boolean(mesFechado)}
          acionamentos={acionamentos.filter((a) => a.turnoId === turnoAberto.id)}
          aoFechar={() => setTurnoAberto(null)}
          aoMudar={() => void carregar()}
        />
      ) : null}

      {previewAberto ? (
        <ModalPreview
          mes={mes}
          jornadas={jornadas.filter((j) => j.ativo)}
          aoFechar={() => setPreviewAberto(false)}
          aoGerar={() => {
            setPreviewAberto(false);
            void carregar();
          }}
        />
      ) : null}
    </div>
  );
}

/* ---------- painel lateral do turno ---------- */

function PainelTurno({
  turno,
  admin,
  mesFechado,
  acionamentos,
  aoFechar,
  aoMudar,
}: {
  turno: TurnoDto;
  admin: boolean;
  mesFechado: boolean;
  acionamentos: AcionamentoDto[];
  aoFechar: () => void;
  aoMudar: () => void;
}) {
  const [registrando, setRegistrando] = useState(false);
  const [editando, setEditando] = useState<AcionamentoDto | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const excluirAcionamento = async (id: string) => {
    setErro(null);
    try {
      await api(`/api/acionamentos/${id}`, { method: "DELETE" });
      aoMudar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  };

  return (
    <div
      className="fixed inset-y-0 right-0 w-full max-w-md z-50 flex flex-col gap-4 p-6 overflow-y-auto"
      style={{ background: "#0a0a0a", borderLeft: "0.5px solid var(--border-12)" }}
      role="dialog"
      aria-label="Detalhes do turno"
    >
      <div className="flex items-start justify-between">
        <div>
          <h2 className="titulo-secao">{turno.jornada.nome}</h2>
          <p className="texto-secundario text-sm mt-1">
            {fmtDataHora(turno.inicio)} → {fmtDataHora(turno.fim)}
          </p>
        </div>
        <button type="button" className="btn-secondary !h-9 !px-2" onClick={aoFechar} aria-label="Fechar painel">
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <div className="card flex flex-col gap-2">
        <span className="rotulo">Escalados</span>
        <span>
          {turno.primario.nome} <span className="texto-terciario text-sm">· primário</span>
          {turno.primario.id !== turno.titularPrimario.id ? (
            <span className="texto-terciario text-sm"> (titular: {turno.titularPrimario.nome})</span>
          ) : null}
        </span>
        <span>
          {turno.secundario.nome} <span className="texto-terciario text-sm">· secundário</span>
          {turno.secundario.id !== turno.titularSecundario.id ? (
            <span className="texto-terciario text-sm">
              {" "}
              (titular: {turno.titularSecundario.nome})
            </span>
          ) : null}
        </span>
      </div>

      <div className="card">
        <span className="rotulo">Substituições</span>
        {turno.substituicoes.length === 0 ? (
          <p className="texto-terciario text-sm mt-2">Nenhuma substituição neste turno.</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-3">
            {turno.substituicoes.map((s) => (
              <li key={s.id} className="text-sm">
                <span className="font-medium">
                  {s.pessoaSaiu.nome} → {s.pessoaEntrou.nome}
                </span>
                <span className="texto-terciario"> · {s.papel.toLowerCase()}</span>
                <span className="block texto-secundario">
                  {fmtDataHora(s.inicio)} a {fmtDataHora(s.fim)} · {s.motivo.toLowerCase()}
                </span>
                <span className="block texto-terciario text-xs">
                  registrada por {s.criadoPor.nome} em {fmtDataHora(s.criadoEm)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {admin ? (
        <div className="card flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="rotulo">Acionamentos do turno</span>
            {!registrando && !editando ? (
              <button
                type="button"
                className="btn-primary !h-9"
                onClick={() => setRegistrando(true)}
                disabled={mesFechado}
              >
                <BellRing size={14} aria-hidden="true" />
                Registrar acionamento
              </button>
            ) : null}
          </div>

          {erro ? <p className="faixa-erro">{erro}</p> : null}

          {acionamentos.length === 0 && !registrando ? (
            <p className="texto-terciario text-sm">Nenhum acionamento registrado.</p>
          ) : null}

          {acionamentos.map((a) => (
            <div key={a.id} className="text-sm flex flex-col gap-1 pb-3" style={{ borderBottom: "0.5px solid rgba(255,255,255,.05)" }}>
              <span>
                <span className="badge badge-vermelho mr-2">{a.severidade}</span>
                <span className="font-medium">{a.titulo}</span>
              </span>
              <span className="texto-secundario">
                {fmtDataHora(a.abertoEm)}
                {a.encerradoEm ? ` → ${fmtDataHora(a.encerradoEm)}` : ""} ·{" "}
                {a.pessoa?.nome ?? "—"}
              </span>
              {a.encerradoEm ? (
                <span className="texto-terciario text-xs">
                  {fmtHoras(
                    (new Date(a.encerradoEm).getTime() - new Date(a.abertoEm).getTime()) / 3_600_000
                  )}{" "}
                  acionado
                </span>
              ) : null}
              {!mesFechado ? (
                <span className="flex gap-2 mt-1">
                  <button
                    type="button"
                    className="btn-secondary !h-8 text-xs"
                    onClick={() => {
                      setEditando(a);
                      setRegistrando(false);
                    }}
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    className="btn-danger !h-8 text-xs"
                    onClick={() => void excluirAcionamento(a.id)}
                  >
                    Excluir
                  </button>
                </span>
              ) : null}
            </div>
          ))}

          {registrando || editando ? (
            <FormAcionamento
              turno={turno}
              existente={editando}
              aoCancelar={() => {
                setRegistrando(false);
                setEditando(null);
              }}
              aoSalvar={() => {
                setRegistrando(false);
                setEditando(null);
                aoMudar();
              }}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/* ---------- formulário de acionamento ---------- */

function paraInputLocal(iso: string): string {
  return DateTime.fromISO(iso, { zone: TZ_UI }).toFormat("yyyy-MM-dd'T'HH:mm");
}

function deInputLocal(valor: string): string | null {
  const d = DateTime.fromFormat(valor, "yyyy-MM-dd'T'HH:mm", { zone: TZ_UI });
  return d.isValid ? d.toUTC().toISO() : null;
}

function FormAcionamento({
  turno,
  existente,
  aoCancelar,
  aoSalvar,
}: {
  turno: TurnoDto;
  existente: AcionamentoDto | null;
  aoCancelar: () => void;
  aoSalvar: () => void;
}) {
  const [severidade, setSeveridade] = useState(existente?.severidade ?? "P2");
  const [titulo, setTitulo] = useState(existente?.titulo ?? "");
  const [descricao, setDescricao] = useState(existente?.descricao ?? "");
  const [abertoEm, setAbertoEm] = useState(
    existente ? paraInputLocal(existente.abertoEm) : paraInputLocal(turno.inicio)
  );
  const [encerradoEm, setEncerradoEm] = useState(
    existente?.encerradoEm ? paraInputLocal(existente.encerradoEm) : paraInputLocal(turno.inicio)
  );
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  // Pessoa efetiva no instante de abertura, com substituições aplicadas.
  const efetivos = useMemo(() => {
    const instante = deInputLocal(abertoEm);
    const t = instante ? new Date(instante).getTime() : new Date(turno.inicio).getTime();
    let primario = turno.titularPrimario;
    let secundario = turno.titularSecundario;
    for (const s of turno.substituicoes) {
      const i = new Date(s.inicio).getTime();
      const f = new Date(s.fim).getTime();
      if (!(i <= t && t < f)) continue;
      if (s.papel === "PRIMARIO") primario = s.pessoaEntrou;
      else secundario = s.pessoaEntrou;
    }
    return { primario, secundario };
  }, [abertoEm, turno]);

  const [pessoaId, setPessoaId] = useState(existente?.pessoa?.id ?? efetivos.primario.id);
  useEffect(() => {
    if (!existente && pessoaId !== efetivos.primario.id && pessoaId !== efetivos.secundario.id) {
      setPessoaId(efetivos.primario.id);
    }
  }, [efetivos, existente, pessoaId]);

  const horasCalculadas = useMemo(() => {
    const i = deInputLocal(abertoEm);
    const f = deInputLocal(encerradoEm);
    if (!i || !f) return null;
    const horas = (new Date(f).getTime() - new Date(i).getTime()) / 3_600_000;
    return horas > 0 ? horas : null;
  }, [abertoEm, encerradoEm]);

  const salvar = async () => {
    setErro(null);
    const inicioIso = deInputLocal(abertoEm);
    const fimIso = deInputLocal(encerradoEm);
    if (!titulo || !inicioIso || !fimIso) {
      setErro("Preencha título, início e fim.");
      return;
    }
    setSalvando(true);
    try {
      const corpo = {
        turnoId: turno.id,
        pessoaId,
        severidade,
        titulo,
        descricao: descricao || null,
        abertoEm: inicioIso,
        encerradoEm: fimIso,
      };
      if (existente) {
        await api(`/api/acionamentos/${existente.id}`, {
          method: "PATCH",
          body: JSON.stringify(corpo),
        });
      } else {
        await api("/api/acionamentos", { method: "POST", body: JSON.stringify(corpo) });
      }
      aoSalvar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 pt-2" style={{ borderTop: "0.5px solid var(--border-08)" }}>
      <span className="titulo-secao">
        {existente ? "Editar acionamento" : "Novo acionamento"}
      </span>
      {erro ? <p className="faixa-erro">{erro}</p> : null}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="ac-sev">
            Severidade
          </label>
          <select
            id="ac-sev"
            className="select"
            value={severidade}
            onChange={(e) => setSeveridade(e.target.value)}
          >
            {["P0", "P1", "P2", "P3"].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="ac-pessoa">
            Responsável
          </label>
          <select
            id="ac-pessoa"
            className="select"
            value={pessoaId}
            onChange={(e) => setPessoaId(e.target.value)}
          >
            <option value={efetivos.primario.id}>{efetivos.primario.nome} (primário)</option>
            <option value={efetivos.secundario.id}>{efetivos.secundario.nome} (secundário)</option>
          </select>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="ac-titulo">
          Título
        </label>
        <input
          id="ac-titulo"
          className="input"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          placeholder="Ex.: fila de pagamentos parada"
        />
      </div>
      <div>
        <label className="label" htmlFor="ac-desc">
          Descrição (opcional)
        </label>
        <textarea
          id="ac-desc"
          className="input"
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="ac-inicio">
            Início
          </label>
          <input
            id="ac-inicio"
            type="datetime-local"
            className="input"
            value={abertoEm}
            onChange={(e) => setAbertoEm(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="ac-fim">
            Fim
          </label>
          <input
            id="ac-fim"
            type="datetime-local"
            className="input"
            value={encerradoEm}
            onChange={(e) => setEncerradoEm(e.target.value)}
          />
        </div>
      </div>
      {horasCalculadas !== null ? (
        <p className="texto-secundario text-sm">
          Horas acionadas: <strong>{fmtHoras(horasCalculadas)}</strong>
        </p>
      ) : null}
      <div className="flex gap-2">
        <button type="button" className="btn-primary" onClick={() => void salvar()} disabled={salvando}>
          {salvando ? "Salvando…" : "Salvar"}
        </button>
        <button type="button" className="btn-secondary" onClick={aoCancelar}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

/* ---------- modal de preview da geração ---------- */

interface PreviewPorJornada {
  jornada: JornadaDto;
  preview: PreviewDto | null;
  erro: string | null;
}

function ModalPreview({
  mes,
  jornadas,
  aoFechar,
  aoGerar,
}: {
  mes: string;
  jornadas: JornadaDto[];
  aoFechar: () => void;
  aoGerar: () => void;
}) {
  const [previews, setPreviews] = useState<PreviewPorJornada[] | null>(null);
  const [gerando, setGerando] = useState(false);
  const [erroGeral, setErroGeral] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const resultados: PreviewPorJornada[] = [];
      for (const jornada of jornadas) {
        try {
          const preview = await api<PreviewDto>(
            `/api/escala/preview?jornadaId=${jornada.id}&mes=${mes}`
          );
          resultados.push({ jornada, preview, erro: null });
        } catch (e) {
          resultados.push({ jornada, preview: null, erro: mensagemDeErro(e) });
        }
      }
      setPreviews(resultados);
    })();
  }, [mes, jornadas]);

  const geraveis =
    previews?.filter((p) => p.preview && p.preview.conflitos.length === 0 && p.preview.turnos.length > 0) ??
    [];
  const comConflito = previews?.filter((p) => p.preview && p.preview.conflitos.length > 0) ?? [];

  const gerar = async () => {
    setGerando(true);
    setErroGeral(null);
    try {
      for (const { jornada } of geraveis) {
        await api("/api/escala/gerar", {
          method: "POST",
          body: JSON.stringify({ jornadaId: jornada.id, mes }),
        });
      }
      aoGerar();
    } catch (e) {
      setErroGeral(mensagemDeErro(e));
      setGerando(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-6"
      style={{ background: "rgba(0,0,0,.7)" }}
      role="dialog"
      aria-label="Preview da geração de escala"
    >
      <div className="card w-full max-w-2xl max-h-[85vh] overflow-y-auto flex flex-col gap-4" style={{ background: "#0d0d0d" }}>
        <div className="flex items-start justify-between">
          <div>
            <h2 className="titulo-secao">Gerar escala — {nomeDoMes(mes)}</h2>
            <p className="texto-secundario text-sm mt-1">
              Confira o rodízio antes de materializar. Nada é gravado até confirmar.
            </p>
          </div>
          <button type="button" className="btn-secondary !h-9 !px-2" onClick={aoFechar} aria-label="Fechar preview">
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {erroGeral ? <p className="faixa-erro">{erroGeral}</p> : null}
        {!previews ? <p className="texto-secundario">Calculando preview…</p> : null}

        {previews?.map(({ jornada, preview, erro }) => (
          <div key={jornada.id} className="flex flex-col gap-2">
            <span className="rotulo">{jornada.nome}</span>
            {erro ? <p className="faixa-erro">{erro}</p> : null}
            {preview && preview.conflitos.length > 0 ? (
              <div className="faixa-erro">
                <p className="font-medium">Já existem turnos no período — nada será gravado:</p>
                <ul className="mt-1 text-xs flex flex-col gap-1">
                  {preview.conflitos.map((c, i) => (
                    <li key={i}>
                      {fmtDataHora(c.inicio)} → {fmtDataHora(c.fim)}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {preview?.avisos.map((a, i) => (
              <p key={i} className="faixa-aviso flex items-center gap-2">
                <AlertTriangle size={14} aria-hidden="true" />
                {a.mensagem}
              </p>
            ))}
            {preview && preview.turnos.length === 0 ? (
              <p className="texto-terciario text-sm">Nenhum handoff dentro do mês.</p>
            ) : null}
            {preview && preview.conflitos.length === 0 && preview.turnos.length > 0 ? (
              <table className="tabela">
                <thead>
                  <tr>
                    <th>Dupla</th>
                    <th>Início</th>
                    <th>Fim</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.turnos.map((t, i) => (
                    <tr key={i}>
                      <td>
                        {t.primarioNome} / {t.secundarioNome}
                        {t.ordemDupla !== undefined ? (
                          <span className="texto-terciario"> · dupla {t.ordemDupla}</span>
                        ) : null}
                      </td>
                      <td>{fmtDataHora(t.inicio)}</td>
                      <td>{fmtDataHora(t.fim)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </div>
        ))}

        <div className="flex gap-2 justify-end">
          <button type="button" className="btn-secondary" onClick={aoFechar}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => void gerar()}
            disabled={gerando || geraveis.length === 0 || comConflito.length === (previews?.length ?? 0)}
          >
            {gerando
              ? "Gerando…"
              : `Confirmar e gravar${geraveis.length > 0 ? ` (${geraveis.length} jornada${geraveis.length > 1 ? "s" : ""})` : ""}`}
          </button>
        </div>
      </div>
    </div>
  );
}
