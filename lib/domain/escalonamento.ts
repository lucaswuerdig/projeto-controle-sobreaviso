// Funções puras do fluxo de acionamento: montagem do roteiro de voz e das
// mensagens de chat. Nenhuma marcação de fornecedor aqui.

import type { MensagemChat } from "./ports/chat";
import type { RoteiroVoz } from "./ports/voice";
import type { AcionamentoReg } from "./ports/repositorio";
import { DateTime } from "luxon";

/** Severidades que acionam gente de madrugada. P2/P3 entram na fila do dia útil. */
export const SEVERIDADES_QUE_ACIONAM: ReadonlyArray<string> = ["P0", "P1"];

export function montarRoteiro(opts: {
  severidade: string;
  titulo: string;
  abertoPorNome: string;
  baseUrl: string;
  provider: string;
}): RoteiroVoz {
  // Frases curtas: TTS erra em frase longa e em sigla colada.
  // Severidade e título sempre; nome de quem abriu; opções por último.
  const texto = [
    "Acionamento da Appmax.",
    `Severidade ${opts.severidade}.`,
    `${opts.titulo}.`,
    `Aberto por ${opts.abertoPorNome}.`,
    "Aperte 1 para assumir o chamado.",
    "Aperte 2 para escalar para o próximo nível.",
  ].join(" ");

  return {
    texto,
    idioma: "pt-BR",
    opcoes: [
      { tecla: "1", acao: "ASSUMIR" },
      { tecla: "2", acao: "ESCALAR" },
    ],
    repetir: 2,
    urlRespostaDtmf: `${opts.baseUrl}/api/webhooks/voz/${opts.provider}/resposta`,
    urlStatus: `${opts.baseUrl}/api/webhooks/voz/${opts.provider}/status`,
  };
}

function hora(d: Date, timezone: string): string {
  return DateTime.fromJSDate(d, { zone: timezone }).toFormat("HH:mm");
}

function linhaContexto(ac: AcionamentoReg): string | null {
  const partes: string[] = [];
  if (ac.contexto) partes.push(ac.contexto);
  if (ac.alcance) {
    const mapa = { UM: "um lojista", VARIOS: "vários lojistas", TODOS: "todos os lojistas", DESCONHECIDO: "alcance desconhecido" };
    partes.push(mapa[ac.alcance]);
  }
  if (ac.perdaFinanceira) {
    const mapa = { SIM: "sim", NAO: "não", DESCONHECIDO: "não se sabe" };
    partes.push(`perda financeira: ${mapa[ac.perdaFinanceira]}`);
  }
  return partes.length ? partes.join(" · ") : null;
}

export interface ContextoMensagem {
  timezone: string;
  baseUrl: string;
  /** Nome de quem está sendo acionado agora (nível atual). */
  acionandoNome?: string;
  acionandoPapel?: string;
  slaMinutos?: number;
  reconhecidoPorNome?: string;
  encerradoPorNome?: string;
  /** Canal de liderança mencionado quando ninguém respondeu. */
  canalLideranca?: string;
}

/** Mensagem única do canal, que se atualiza a cada mudança de estado. */
export function montarMensagemChat(ac: AcionamentoReg, ctx: ContextoMensagem): MensagemChat {
  const urlChamado = `${ctx.baseUrl}/acionamentos/${ac.id}`;
  const campos: MensagemChat["campos"] = [
    { rotulo: "Aberto por", valor: `${ac.abertoPorEmail ?? "api"}  às ${hora(ac.abertoEm, ctx.timezone)}` },
  ];
  const contexto = linhaContexto(ac);
  if (contexto) campos.push({ rotulo: "Contexto", valor: contexto });

  if (ac.status === "ABERTO") {
    if (ctx.acionandoNome) {
      campos.push({ rotulo: "Acionando", valor: `${ctx.acionandoNome}${ctx.acionandoPapel ? ` (${ctx.acionandoPapel})` : ""}` });
    }
    campos.push({
      rotulo: "Status",
      valor: ctx.slaMinutos ? `aguardando ack · SLA ${ctx.slaMinutos} min` : "aguardando ack",
    });
    return {
      titulo: `🔴 Sobreaviso acionado · ${ac.severidade}`,
      subtitulo: ac.titulo,
      texto: `Sobreaviso acionado · ${ac.severidade} · ${ac.titulo}`,
      campos,
      botoes: [
        { rotulo: "Assumir", acao: "ASSUMIR" },
        { rotulo: "Escalar agora", acao: "ESCALAR" },
        { rotulo: "Abrir chamado ↗", url: urlChamado },
      ],
    };
  }

  if (ac.status === "RECONHECIDO") {
    const ackMin =
      ac.reconhecidoEm != null
        ? Math.round((ac.reconhecidoEm.getTime() - ac.abertoEm.getTime()) / 60_000)
        : null;
    campos.push({
      rotulo: "Assumido",
      valor: `${ctx.reconhecidoPorNome ?? "?"} às ${ac.reconhecidoEm ? hora(ac.reconhecidoEm, ctx.timezone) : "?"}${
        ackMin != null ? ` (ack em ${ackMin} min)` : ""
      }`,
    });
    return {
      titulo: `🟡 Em atendimento · ${ac.severidade}`,
      subtitulo: ac.titulo,
      texto: `Em atendimento · ${ac.severidade} · ${ac.titulo}`,
      campos,
      botoes: [
        { rotulo: "Encerrar", acao: "ENCERRAR" },
        { rotulo: "Abrir chamado ↗", url: urlChamado },
      ],
    };
  }

  if (ac.status === "NAO_ATENDIDO") {
    campos.push({
      rotulo: "Status",
      valor: `NINGUÉM RESPONDEU — todos os níveis esgotados${ctx.canalLideranca ? ` · ${ctx.canalLideranca}` : ""}`,
    });
    return {
      titulo: `🔴 Sem resposta · ${ac.severidade}`,
      subtitulo: ac.titulo,
      texto: `Sem resposta · ${ac.severidade} · ${ac.titulo}`,
      campos,
      botoes: [
        { rotulo: "Assumir", acao: "ASSUMIR" },
        { rotulo: "Abrir chamado ↗", url: urlChamado },
      ],
    };
  }

  // ENCERRADO
  const duracaoMin =
    ac.encerradoEm != null ? Math.round((ac.encerradoEm.getTime() - ac.abertoEm.getTime()) / 60_000) : null;
  campos.push({
    rotulo: "Encerrado",
    valor: `${ctx.encerradoPorNome ?? ctx.reconhecidoPorNome ?? "?"} às ${
      ac.encerradoEm ? hora(ac.encerradoEm, ctx.timezone) : "?"
    }${duracaoMin != null ? ` · ${duracaoMin} min` : ""}`,
  });
  return {
    titulo: `🟢 Encerrado · ${ac.severidade}`,
    subtitulo: ac.titulo,
    texto: `Encerrado · ${ac.severidade} · ${ac.titulo}`,
    campos,
    botoes: [{ rotulo: "Abrir chamado ↗", url: urlChamado }],
  };
}

/** Linha curta da timeline na thread. */
export function linhaThread(quando: Date, timezone: string, texto: string): string {
  return `${hora(quando, timezone)}  ${texto}`;
}
