// T2–T14 da seção 10 do PRD da Fase 2 — o escalonamento inteiro SEM REDE:
// repositório em memória, VoiceProvider fake e chat falso. T1 (contrato de
// providers) vive em contrato-voz.test.ts.

import { describe, expect, it } from "vitest";
import { horasPessoaMes } from "@/lib/domain/horas";
import {
  CARLOS,
  DENYSON,
  LUCAS,
  RAFAEL,
  aberturaPadrao,
  cenario,
} from "./apoio-escalonamento";
import { TZ } from "./fixtures";

function unico<T>(lista: T[]): T {
  expect(lista).toHaveLength(1);
  return lista[0];
}

describe("T2 — escalonamento sem ack", () => {
  it("nível 1 → espera → nível 2 → nível 3, nos tempos da política", async () => {
    const { servico, voz, relogio } = cenario();

    const r = await servico.abrir(aberturaPadrao());
    expect(r.tipo).toBe("ok");
    expect(unico(voz.ligacoes).para).toBe(CARLOS.telefone);

    // antes do prazo, nada acontece
    relogio.avancarMin(5);
    expect((await servico.tick()).processados).toBe(0);

    // 10 min sem ack → nível 2 (secundário)
    relogio.avancarMin(5);
    expect((await servico.tick()).processados).toBe(1);
    expect(voz.ligacoes).toHaveLength(2);
    expect(voz.ultima()!.para).toBe(RAFAEL.telefone);

    // mais 10 min → nível 3 (pessoa fixa)
    relogio.avancarMin(10);
    expect((await servico.tick()).processados).toBe(1);
    expect(voz.ligacoes).toHaveLength(3);
    expect(voz.ultima()!.para).toBe(LUCAS.telefone);
  });
});

describe("T3 — ack por DTMF no nível 1", () => {
  it("para o relógio, proximaEscalacaoEm fica nulo, nível 2 não é notificado", async () => {
    const { servico, voz, repo, relogio } = cenario();
    const r = await servico.abrir(aberturaPadrao());
    if (r.tipo !== "ok") throw new Error("abertura falhou");
    const chamadaId = voz.ultima()!.chamadaId;

    await servico.processarEventoVoz("fake", { tipo: "ATENDIDA", chamadaId });
    await servico.processarEventoVoz("fake", { tipo: "DTMF", chamadaId, tecla: "1" });

    const ac = (await repo.buscar(r.acionamento.id))!;
    expect(ac.status).toBe("RECONHECIDO");
    expect(ac.reconhecidoPorId).toBe(CARLOS.id);
    expect(ac.proximaEscalacaoEm).toBeNull();

    relogio.avancarMin(15);
    expect((await servico.tick()).processados).toBe(0);
    expect(voz.ligacoes).toHaveLength(1); // nível 2 nunca foi ligado
  });
});

describe("T4 — ack por botão do Slack", () => {
  it("mesmo efeito do DTMF, pelo mesmo serviço de domínio", async () => {
    const { servico, repo } = cenario();
    const r = await servico.abrir(aberturaPadrao());
    if (r.tipo !== "ok") throw new Error("abertura falhou");

    const evento = {
      tipo: "ACAO" as const,
      acao: "ASSUMIR" as const,
      acionamentoId: r.acionamento.id,
      usuarioChatId: "U-rafael",
      chaveIdempotencia: "U-rafael:ASSUMIR:clique-1",
    };
    const t = await servico.processarEventoChat(evento);
    expect(t.tipo).toBe("ok");

    const ac = (await repo.buscar(r.acionamento.id))!;
    expect(ac.status).toBe("RECONHECIDO");
    expect(ac.reconhecidoPorId).toBe(RAFAEL.id);
    expect(ac.proximaEscalacaoEm).toBeNull();
  });

  it("reenvio do Slack (mesma chave de idempotência) não vira segunda transição", async () => {
    const { servico, repo } = cenario();
    const r = await servico.abrir(aberturaPadrao());
    if (r.tipo !== "ok") throw new Error("abertura falhou");

    const evento = {
      tipo: "ACAO" as const,
      acao: "ASSUMIR" as const,
      acionamentoId: r.acionamento.id,
      usuarioChatId: "U-carlos",
      chaveIdempotencia: "U-carlos:ASSUMIR:clique-1",
    };
    await servico.processarEventoChat(evento);
    await servico.processarEventoChat(evento); // reenvio
    expect(repo.eventosDoTipo(r.acionamento.id, "ACK")).toHaveLength(1);
  });
});

describe("T5 — não atendida acelera", () => {
  it("NAO_ATENDIDA nas duas tentativas escala sem esperar esperaMinutos", async () => {
    const { servico, voz, repo } = cenario();
    const r = await servico.abrir(aberturaPadrao());
    if (r.tipo !== "ok") throw new Error("abertura falhou");

    // 1ª tentativa não atendida → liga de novo para a MESMA pessoa
    await servico.processarEventoVoz("fake", { tipo: "NAO_ATENDIDA", chamadaId: voz.ligacoes[0].chamadaId });
    expect(voz.ligacoes).toHaveLength(2);
    expect(voz.ligacoes[1].para).toBe(CARLOS.telefone);

    // 2ª tentativa não atendida → escala JÁ, sem avançar o relógio
    await servico.processarEventoVoz("fake", { tipo: "NAO_ATENDIDA", chamadaId: voz.ligacoes[1].chamadaId });
    expect(voz.ligacoes).toHaveLength(3);
    expect(voz.ultima()!.para).toBe(RAFAEL.telefone);

    const ac = (await repo.buscar(r.acionamento.id))!;
    expect(ac.nivelAtual).toBe(2);
    expect(ac.status).toBe("ABERTO");
  });
});

describe("T6 — caixa postal", () => {
  it("é tratada como não atendida, nunca como ack", async () => {
    const { servico, voz, repo } = cenario();
    const r = await servico.abrir(aberturaPadrao());
    if (r.tipo !== "ok") throw new Error("abertura falhou");

    await servico.processarEventoVoz("fake", { tipo: "CAIXA_POSTAL", chamadaId: voz.ligacoes[0].chamadaId });
    await servico.processarEventoVoz("fake", { tipo: "CAIXA_POSTAL", chamadaId: voz.ligacoes[1].chamadaId });

    const ac = (await repo.buscar(r.acionamento.id))!;
    expect(ac.status).toBe("ABERTO"); // jamais RECONHECIDO
    expect(ac.nivelAtual).toBe(2); // escalou imediatamente
    const statusTentativas = repo.tentativas.filter((t) => t.canal === "VOZ").map((t) => t.status);
    expect(statusTentativas).toContain("CAIXA_POSTAL");
    expect(statusTentativas).not.toContain("ATENDIDA");
  });
});

describe("T7 — corrida de ack", () => {
  it("dois acks simultâneos: um vence, o outro recebe quem assumiu", async () => {
    const { servico, repo } = cenario();
    const r = await servico.abrir(aberturaPadrao());
    if (r.tipo !== "ok") throw new Error("abertura falhou");

    const [a, b] = await Promise.all([
      servico.ack(r.acionamento.id, CARLOS.id, "SLACK"),
      servico.ack(r.acionamento.id, RAFAEL.id, "SLACK"),
    ]);
    if (a.tipo !== "ok" || b.tipo !== "ok") throw new Error("ack falhou");

    const vencedores = [a, b].filter((x) => !x.jaAssumidoPor);
    const perdedores = [a, b].filter((x) => x.jaAssumidoPor);
    expect(vencedores).toHaveLength(1);
    expect(perdedores).toHaveLength(1);

    const ac = (await repo.buscar(r.acionamento.id))!;
    expect(perdedores[0].jaAssumidoPor).toBe(ac.reconhecidoPorId);
    expect(ac.status).toBe("RECONHECIDO");
  });
});

describe("T8 — substituição ativa", () => {
  it("liga para quem entrou, não para quem saiu", async () => {
    const { servico, voz, repo, relogio } = cenario();
    repo.turnos.get("turno-1")!.substituicoes.push({
      papel: "PRIMARIO",
      pessoaEntrouId: DENYSON.id,
      inicio: relogio.agora,
      fim: new Date(relogio.agora.getTime() + 2 * 3600_000),
    });

    await servico.abrir(aberturaPadrao());
    expect(unico(voz.ligacoes).para).toBe(DENYSON.telefone);
  });
});

describe("T9 — sem cobertura", () => {
  it("devolve 409 sem_cobertura e nenhuma ligação é disparada", async () => {
    const { servico, voz } = cenario({ semTurno: true });
    const r = await servico.abrir(aberturaPadrao());
    expect(r).toMatchObject({ tipo: "erro", status: 409, erro: "sem_cobertura" });
    expect(voz.ligacoes).toHaveLength(0);
  });

  it("P2 não aciona ninguém: aceita, registra e entra na fila do dia útil", async () => {
    const { servico, voz } = cenario({ semTurno: true });
    const r = await servico.abrir(aberturaPadrao({ severidade: "P2" }));
    expect(r.tipo).toBe("ok");
    if (r.tipo === "ok") expect(r.aciona).toBe(false);
    expect(voz.ligacoes).toHaveLength(0);
  });
});

describe("T10 — esgotamento", () => {
  it("todos os níveis e repetições sem ack → NAO_ATENDIDO, não ENCERRADO", async () => {
    const { servico, repo, relogio } = cenario();
    const r = await servico.abrir(aberturaPadrao());
    if (r.tipo !== "ok") throw new Error("abertura falhou");

    for (let i = 0; i < 3; i++) {
      relogio.avancarMin(10);
      await servico.tick();
    }

    const ac = (await repo.buscar(r.acionamento.id))!;
    expect(ac.status).toBe("NAO_ATENDIDO");
    expect(ac.status).not.toBe("ENCERRADO");
    expect(ac.proximaEscalacaoEm).toBeNull();
    expect(repo.eventosDoTipo(r.acionamento.id, "ESGOTADO")).toHaveLength(1);
  });

  it("B4 — ack tardio depois de NAO_ATENDIDO volta para RECONHECIDO", async () => {
    const { servico, repo, relogio } = cenario();
    const r = await servico.abrir(aberturaPadrao());
    if (r.tipo !== "ok") throw new Error("abertura falhou");
    for (let i = 0; i < 3; i++) {
      relogio.avancarMin(10);
      await servico.tick();
    }

    const t = await servico.ack(r.acionamento.id, RAFAEL.id, "WEB");
    expect(t.tipo).toBe("ok");
    const ac = (await repo.buscar(r.acionamento.id))!;
    expect(ac.status).toBe("RECONHECIDO");
    expect(ac.reconhecidoPorId).toBe(RAFAEL.id);
  });
});

describe("T11 — Slack fora do ar", () => {
  it("o acionamento prossegue, a falha é registrada e a ligação acontece", async () => {
    const { servico, voz, repo, chat } = cenario();
    chat.foraDoAr = true;

    const r = await servico.abrir(aberturaPadrao());
    expect(r.tipo).toBe("ok");
    expect(voz.ligacoes).toHaveLength(1); // o telefone tocou
    const falhasSlack = repo.tentativas.filter((t) => t.canal === "SLACK" && t.status === "FALHOU");
    expect(falhasSlack.length).toBeGreaterThan(0);
  });
});

describe("T12 — horas acionadas", () => {
  it("de abertoEm a encerradoEm, atribuídas a quem deu o ack", async () => {
    const { servico, repo, relogio } = cenario();
    const r = await servico.abrir(aberturaPadrao());
    if (r.tipo !== "ok") throw new Error("abertura falhou");

    relogio.avancarMin(5);
    await servico.ack(r.acionamento.id, RAFAEL.id, "SLACK");
    relogio.avancarMin(55);
    await servico.encerrar(r.acionamento.id, RAFAEL.id, false);

    const ac = (await repo.buscar(r.acionamento.id))!;
    expect(ac.pessoaId).toBe(RAFAEL.id);
    expect(ac.encerradoEm).not.toBeNull();

    const like = { pessoaId: ac.pessoaId, abertoEm: ac.abertoEm, encerradoEm: ac.encerradoEm };
    expect(horasPessoaMes(RAFAEL.id, "2026-12", TZ, [], [], [like]).horasAcionado).toBe(1);
    expect(horasPessoaMes(CARLOS.id, "2026-12", TZ, [], [], [like]).horasAcionado).toBe(0);
  });

  it("NAO_ATENDIDO não gera hora acionada para ninguém", async () => {
    const { servico, repo, relogio } = cenario();
    const r = await servico.abrir(aberturaPadrao());
    if (r.tipo !== "ok") throw new Error("abertura falhou");
    for (let i = 0; i < 3; i++) {
      relogio.avancarMin(10);
      await servico.tick();
    }

    const ac = (await repo.buscar(r.acionamento.id))!;
    expect(ac.status).toBe("NAO_ATENDIDO");
    const like = { pessoaId: ac.pessoaId, abertoEm: ac.abertoEm, encerradoEm: ac.encerradoEm };
    for (const p of [CARLOS, RAFAEL, LUCAS]) {
      expect(horasPessoaMes(p.id, "2026-12", TZ, [], [], [like]).horasAcionado).toBe(0);
    }
  });
});

describe("T13 — dedup de ingest", () => {
  it("mesmo dedupKey em 5 minutos não abre chamado novo", async () => {
    const { servico, voz, relogio } = cenario();
    const r1 = await servico.abrir(aberturaPadrao({ origem: "API", dedupKey: "alerta-fila" }));
    if (r1.tipo !== "ok") throw new Error("abertura falhou");
    expect(voz.ligacoes).toHaveLength(1);

    relogio.avancarMin(2);
    const r2 = await servico.abrir(aberturaPadrao({ origem: "API", dedupKey: "alerta-fila" }));
    if (r2.tipo !== "ok") throw new Error("abertura falhou");
    expect(r2.dedup).toBe(true);
    expect(r2.acionamento.id).toBe(r1.acionamento.id);
    expect(voz.ligacoes).toHaveLength(1); // nenhuma ligação nova

    // fora da janela, abre chamado novo
    relogio.avancarMin(10);
    const r3 = await servico.abrir(aberturaPadrao({ origem: "API", dedupKey: "alerta-fila" }));
    if (r3.tipo !== "ok") throw new Error("abertura falhou");
    expect(r3.dedup).toBe(false);
    expect(r3.acionamento.id).not.toBe(r1.acionamento.id);
  });
});

describe("T14 — cron concorrente", () => {
  it("duas execuções simultâneas não escalam o mesmo chamado duas vezes", async () => {
    const { servico, voz, repo, relogio } = cenario();
    const r = await servico.abrir(aberturaPadrao());
    if (r.tipo !== "ok") throw new Error("abertura falhou");
    relogio.avancarMin(10);

    const [t1, t2] = await Promise.all([servico.tick(), servico.tick()]);
    expect(t1.processados + t2.processados).toBe(1);

    const ac = (await repo.buscar(r.acionamento.id))!;
    expect(ac.nivelAtual).toBe(2); // escalou UMA vez
    expect(repo.eventosDoTipo(r.acionamento.id, "ESCALADO")).toHaveLength(1);
    expect(voz.ligacoes.filter((l) => l.para === RAFAEL.telefone)).toHaveLength(1);
  });
});

describe("regras de borda complementares", () => {
  it("B7 — plantonista sem telefone: registra FALHOU e escala no prazo normal", async () => {
    const { servico, voz, repo, relogio } = cenario();
    repo.pessoas.set(CARLOS.id, { ...CARLOS, telefone: null });

    const r = await servico.abrir(aberturaPadrao());
    if (r.tipo !== "ok") throw new Error("abertura falhou");
    expect(voz.ligacoes).toHaveLength(0);
    const falha = repo.tentativas.find((t) => t.canal === "VOZ" && t.status === "FALHOU");
    expect(falha?.erro).toBe("pessoa_sem_telefone");

    // escala no prazo normal (não imediatamente)
    relogio.avancarMin(5);
    expect((await servico.tick()).processados).toBe(0);
    relogio.avancarMin(5);
    expect((await servico.tick()).processados).toBe(1);
    expect(voz.ultima()!.para).toBe(RAFAEL.telefone);
  });

  it("B9 — provedor de voz fora do ar: registra FALHOU e escala imediatamente", async () => {
    const { servico, voz, repo, relogio } = cenario();
    voz.foraDoAr = true;

    const r = await servico.abrir(aberturaPadrao());
    if (r.tipo !== "ok") throw new Error("abertura falhou");

    const ac = (await repo.buscar(r.acionamento.id))!;
    // proximaEscalacaoEm = agora → o próximo tick escala sem esperar
    expect(ac.proximaEscalacaoEm?.getTime()).toBe(relogio.agora.getTime());
    expect((await servico.tick()).processados).toBe(1);
    const depois = (await repo.buscar(r.acionamento.id))!;
    expect(depois.nivelAtual).toBe(2);
  });

  it("B8 — mês fechado recusa com 423", async () => {
    const { servico, repo } = cenario();
    repo.fechado = true;
    const r = await servico.abrir(aberturaPadrao());
    expect(r).toMatchObject({ tipo: "erro", status: 423, erro: "mes_fechado" });
  });

  it("segundo ack em RECONHECIDO não troca o responsável", async () => {
    const { servico, repo } = cenario();
    const r = await servico.abrir(aberturaPadrao());
    if (r.tipo !== "ok") throw new Error("abertura falhou");

    await servico.ack(r.acionamento.id, CARLOS.id, "VOZ");
    const segundo = await servico.ack(r.acionamento.id, RAFAEL.id, "SLACK");
    if (segundo.tipo !== "ok") throw new Error("ack falhou");
    expect(segundo.jaAssumidoPor).toBe(CARLOS.id);

    const ac = (await repo.buscar(r.acionamento.id))!;
    expect(ac.reconhecidoPorId).toBe(CARLOS.id);
  });

  it("B10 — webhook de voz duplicado é ignorado", async () => {
    const { servico, voz, repo } = cenario();
    const r = await servico.abrir(aberturaPadrao());
    if (r.tipo !== "ok") throw new Error("abertura falhou");
    const chamadaId = voz.ligacoes[0].chamadaId;

    await servico.processarEventoVoz("fake", { tipo: "NAO_ATENDIDA", chamadaId });
    const ligacoesAposPrimeiro = voz.ligacoes.length;
    await servico.processarEventoVoz("fake", { tipo: "NAO_ATENDIDA", chamadaId }); // reenvio
    expect(voz.ligacoes.length).toBe(ligacoesAposPrimeiro); // não ligou de novo

    const ac = (await repo.buscar(r.acionamento.id))!;
    expect(ac.tentativaVozAtual).toBe(2); // continua na 2ª tentativa, não pulou
  });
});
