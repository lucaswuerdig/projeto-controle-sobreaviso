"use client";

// Formulário de abertura de chamado (PRD Fase 2, seção 4). Antes de enviar,
// a tela mostra QUEM será acionado e o SLA de ack — quem abre precisa saber
// que está acordando alguém. P2/P3 não acionam ninguém: entram na fila do
// próximo dia útil. Só severidade, título e descrição são obrigatórios; o
// resto ajuda e não pode virar barreira às 3h da manhã.

import { useEffect, useState } from "react";
import { PhoneCall, Siren } from "lucide-react";
import { api, mensagemDeErro } from "@/lib/ui/api";

interface PlantaoDto {
  cobertura: {
    primario: { id: string; nome: string };
    secundario: { id: string; nome: string };
    turno: { fim: string };
  } | null;
}

const SEVERIDADES = [
  { valor: "P0", rotulo: "P0", descricao: "Sistema parado ou perda financeira em curso. Liga agora." },
  { valor: "P1", rotulo: "P1", descricao: "Funcionalidade crítica degradada. Liga agora." },
  { valor: "P2", rotulo: "P2", descricao: "Problema relevante que pode esperar o próximo dia útil." },
  { valor: "P3", rotulo: "P3", descricao: "Dúvida ou melhoria, sem urgência." },
];

const CONTEXTOS = [
  "Assinatura",
  "Split",
  "Link de Pagamento",
  "Appstore",
  "Integrações",
  "AppHook",
  "Checkout",
  "Outro",
];

const SLA_ACK_MIN = 10;

interface Aberto {
  id: string;
  status: string;
  notificando: string[];
  aciona: boolean;
}

export default function AbrirClient() {
  const [plantao, setPlantao] = useState<PlantaoDto | null>(null);

  const [severidade, setSeveridade] = useState("P1");
  const [titulo, setTitulo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [desdeQuando, setDesdeQuando] = useState("");
  const [clienteAfetado, setClienteAfetado] = useState("");
  const [contexto, setContexto] = useState("");
  const [alcance, setAlcance] = useState("");
  const [perdaFinanceira, setPerdaFinanceira] = useState("");
  const [comoReproduzir, setComoReproduzir] = useState("");
  const [jaTentou, setJaTentou] = useState("");

  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aberto, setAberto] = useState<Aberto | null>(null);

  useEffect(() => {
    api<PlantaoDto>("/api/plantao/agora")
      .then(setPlantao)
      .catch(() => setPlantao({ cobertura: null }));
  }, []);

  const aciona = severidade === "P0" || severidade === "P1";
  const semCobertura = plantao !== null && plantao.cobertura === null;

  const enviar = async () => {
    setEnviando(true);
    setErro(null);
    try {
      const r = await api<Aberto>("/api/acionamentos", {
        method: "POST",
        body: JSON.stringify({
          severidade,
          titulo,
          descricao,
          desdeQuando: desdeQuando ? new Date(desdeQuando).toISOString() : undefined,
          clienteAfetado: clienteAfetado || undefined,
          contexto: contexto || undefined,
          alcance: alcance || undefined,
          perdaFinanceira: perdaFinanceira || undefined,
          comoReproduzir: comoReproduzir || undefined,
          jaTentou: jaTentou || undefined,
        }),
      });
      setAberto(r);
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setEnviando(false);
    }
  };

  if (aberto) {
    return (
      <div className="flex flex-col gap-6 max-w-2xl">
        <h1 className="titulo-tela">Chamado aberto</h1>
        <section className="card flex flex-col gap-3">
          {aberto.aciona ? (
            <>
              <p className="flex items-center gap-2">
                <PhoneCall size={18} aria-hidden="true" />
                Ligando agora para {aberto.notificando.join(", ") || "o plantonista"}.
              </p>
              <p className="texto-terciario text-sm">
                Sem confirmação em {SLA_ACK_MIN} minutos, o próximo nível é acionado automaticamente.
                Acompanhe pelo canal do Slack.
              </p>
            </>
          ) : (
            <p>
              Registrado como {severidade}. Ninguém será acordado: o chamado entra na fila do
              próximo dia útil.
            </p>
          )}
          <p className="texto-terciario text-xs">Identificador: {aberto.id}</p>
        </section>
        <button type="button" className="btn-secondary self-start" onClick={() => setAberto(null)}>
          Abrir outro chamado
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 max-w-2xl">
      <header>
        <h1 className="titulo-tela">Abrir chamado</h1>
        <p className="texto-terciario text-sm mt-1">
          O seu e-mail fica registrado no chamado e aparece no Slack. Não há abertura anônima.
        </p>
      </header>

      {erro ? <p className="faixa-erro">{erro}</p> : null}

      {/* Quem será acionado — quem abre precisa saber que está acordando alguém */}
      {aciona ? (
        <section className="card flex flex-col gap-2">
          <span className="titulo-secao flex items-center gap-2">
            <Siren size={16} aria-hidden="true" />
            Quem será acionado
          </span>
          {plantao === null ? (
            <p className="texto-terciario text-sm">Carregando plantão…</p>
          ) : plantao.cobertura ? (
            <>
              <p className="text-sm">
                {plantao.cobertura.primario.nome} (primário) e, sem resposta,{" "}
                {plantao.cobertura.secundario.nome} (secundário).
              </p>
              <p className="texto-terciario text-sm">
                SLA de confirmação: {SLA_ACK_MIN} minutos por nível, com ligação telefônica.
              </p>
            </>
          ) : (
            <p className="text-sm">
              Ninguém está de sobreaviso neste momento — a janela entre 23:00 e 07:00 em dias de
              semana é descoberta por decisão do time. Para incidente grave agora, acione a
              liderança diretamente pelo canal do Slack.
            </p>
          )}
        </section>
      ) : (
        <p className="faixa-aviso">
          {severidade} não aciona ninguém. O chamado será registrado e entra na fila do próximo dia
          útil.
        </p>
      )}

      <section className="card flex flex-col gap-4">
        <div>
          <span className="label">Severidade</span>
          <div className="flex flex-col gap-2">
            {SEVERIDADES.map((s) => (
              <label key={s.valor} className="flex items-start gap-3 cursor-pointer">
                <input
                  type="radio"
                  name="severidade"
                  value={s.valor}
                  checked={severidade === s.valor}
                  onChange={() => setSeveridade(s.valor)}
                  className="mt-1"
                />
                <span>
                  <span className="text-sm font-medium">{s.rotulo}</span>
                  <span className="block texto-terciario text-sm">{s.descricao}</span>
                </span>
              </label>
            ))}
          </div>
        </div>

        <div>
          <label className="label" htmlFor="a-titulo">
            Título
          </label>
          <input
            id="a-titulo"
            className="input"
            maxLength={120}
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            placeholder="Ex.: Fila de webhooks parada"
          />
          <span className="texto-terciario text-xs">
            Máx. 120 caracteres. Vira o assunto da ligação e do Slack.
          </span>
        </div>

        <div>
          <label className="label" htmlFor="a-descricao">
            O que está acontecendo
          </label>
          <textarea
            id="a-descricao"
            className="input"
            rows={4}
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
          />
        </div>
      </section>

      <section className="card flex flex-col gap-4">
        <span className="titulo-secao">Contexto (opcional — não trave aqui às 3h da manhã)</span>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="label" htmlFor="a-desde">
              Desde quando
            </label>
            <input
              id="a-desde"
              type="datetime-local"
              className="input"
              value={desdeQuando}
              onChange={(e) => setDesdeQuando(e.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="a-cliente">
              Cliente ou loja afetada
            </label>
            <input
              id="a-cliente"
              className="input"
              value={clienteAfetado}
              onChange={(e) => setClienteAfetado(e.target.value)}
              placeholder="Nome ou ID do lojista"
            />
          </div>
          <div>
            <label className="label" htmlFor="a-contexto">
              Contexto / produto
            </label>
            <select
              id="a-contexto"
              className="select"
              value={contexto}
              onChange={(e) => setContexto(e.target.value)}
            >
              <option value="">—</option>
              {CONTEXTOS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="a-alcance">
              Quantos afetados
            </label>
            <select
              id="a-alcance"
              className="select"
              value={alcance}
              onChange={(e) => setAlcance(e.target.value)}
            >
              <option value="">—</option>
              <option value="UM">Um lojista</option>
              <option value="VARIOS">Vários</option>
              <option value="TODOS">Todos</option>
              <option value="DESCONHECIDO">Não sei</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="a-perda">
              Tem perda financeira?
            </label>
            <select
              id="a-perda"
              className="select"
              value={perdaFinanceira}
              onChange={(e) => setPerdaFinanceira(e.target.value)}
            >
              <option value="">—</option>
              <option value="SIM">Sim</option>
              <option value="NAO">Não</option>
              <option value="DESCONHECIDO">Não sei</option>
            </select>
          </div>
        </div>

        <div>
          <label className="label" htmlFor="a-reproduzir">
            Como reproduzir / onde ver
          </label>
          <input
            id="a-reproduzir"
            className="input"
            value={comoReproduzir}
            onChange={(e) => setComoReproduzir(e.target.value)}
            placeholder="Link do log, do pedido, do painel"
          />
        </div>

        <div>
          <label className="label" htmlFor="a-tentou">
            Já tentou algo?
          </label>
          <input
            id="a-tentou"
            className="input"
            value={jaTentou}
            onChange={(e) => setJaTentou(e.target.value)}
            placeholder="Evita o plantonista repetir o que já foi feito"
          />
        </div>
      </section>

      <button
        type="button"
        className="btn-primary self-start"
        disabled={enviando || !titulo || !descricao || (aciona && semCobertura)}
        onClick={() => void enviar()}
      >
        {enviando
          ? "Abrindo…"
          : aciona
            ? "Abrir chamado e ligar para o plantonista"
            : "Registrar para o próximo dia útil"}
      </button>
    </div>
  );
}
