import { PrismaClient, Regime } from "@prisma/client";

const prisma = new PrismaClient();

// Cenário real do time — o melhor caso de teste disponível (PRD 11.1).
// Os regimes são fictícios, distribuídos entre os três valores para
// exercitar o agrupamento do relatório de horas.

const pessoas: Array<{ nome: string; email: string; regime: Regime; papel?: "ADMIN" | "MEMBER" }> = [
  { nome: "Lucas Wuerdig", email: "lucas.wuerdig@appmax.com.br", regime: "CLT", papel: "ADMIN" },
  { nome: "Eduardo Tonel", email: "eduardo.tonel@appmax.com.br", regime: "COOPERADO" },
  { nome: "Eduardo Raghi", email: "eduardo.raghi@appmax.com.br", regime: "PJ" },
  { nome: "Steve", email: "steve@appmax.com.br", regime: "COOPERADO" },
  { nome: "Gustavo", email: "gustavo@appmax.com.br", regime: "CLT" },
  { nome: "Lucas Eichner", email: "lucas.eichner@appmax.com.br", regime: "PJ" },
  { nome: "Denyson", email: "denyson@appmax.com.br", regime: "COOPERADO" },
  { nome: "Vinícius", email: "vinicius@appmax.com.br", regime: "PJ" },
  { nome: "Otávio", email: "otavio@appmax.com.br", regime: "CLT" },
  { nome: "Carlos Henrique", email: "carlos.henrique@appmax.com.br", regime: "COOPERADO" },
  { nome: "Rafael", email: "rafael@appmax.com.br", regime: "PJ" },
];

const duplas: Array<[string, string]> = [
  ["eduardo.tonel@appmax.com.br", "eduardo.raghi@appmax.com.br"],
  ["steve@appmax.com.br", "gustavo@appmax.com.br"],
  ["lucas.eichner@appmax.com.br", "denyson@appmax.com.br"],
  ["vinicius@appmax.com.br", "otavio@appmax.com.br"],
  ["carlos.henrique@appmax.com.br", "rafael@appmax.com.br"],
];

async function main() {
  const porEmail = new Map<string, string>();
  for (const p of pessoas) {
    const row = await prisma.pessoa.upsert({
      where: { email: p.email },
      update: { nome: p.nome, regime: p.regime, papel: p.papel ?? "MEMBER", ativo: true },
      create: {
        nome: p.nome,
        email: p.email,
        regime: p.regime,
        papel: p.papel ?? "MEMBER",
        ativo: true,
      },
    });
    porEmail.set(p.email, row.id);
  }

  const time = await prisma.time.upsert({
    where: { id: "time-engenharia" },
    update: {},
    create: { id: "time-engenharia", nome: "Engenharia", ativo: true },
  });

  for (const email of porEmail.keys()) {
    await prisma.timeMembro.upsert({
      where: { timeId_pessoaId: { timeId: time.id, pessoaId: porEmail.get(email)! } },
      update: {},
      create: { timeId: time.id, pessoaId: porEmail.get(email)! },
    });
  }

  for (let i = 0; i < duplas.length; i++) {
    const [primarioEmail, secundarioEmail] = duplas[i];
    const id = `dupla-${i + 1}`;
    await prisma.dupla.upsert({
      where: { id },
      update: { ordem: i + 1 },
      create: {
        id,
        timeId: time.id,
        ordem: i + 1,
        primarioId: porEmail.get(primarioEmail)!,
        secundarioId: porEmail.get(secundarioEmail)!,
        ativo: true,
      },
    });
  }

  const semana = await prisma.jornada.upsert({
    where: { id: "jornada-semana" },
    update: {},
    create: {
      id: "jornada-semana",
      nome: "Semana",
      timezone: "America/Sao_Paulo",
      handoffDiaSemana: 1, // segunda
      handoffHora: "09:00",
      ativo: true,
    },
  });
  await prisma.regraCobertura.deleteMany({ where: { jornadaId: semana.id } });
  await prisma.regraCobertura.create({
    data: { jornadaId: semana.id, diasSemana: [1, 2, 3, 4], horaInicio: "19:00", horaFim: "23:00" },
  });

  const fds = await prisma.jornada.upsert({
    where: { id: "jornada-fds" },
    update: {},
    create: {
      id: "jornada-fds",
      nome: "Fim de semana",
      timezone: "America/Sao_Paulo",
      handoffDiaSemana: 5, // sexta
      handoffHora: "12:00",
      ativo: true,
    },
  });
  await prisma.regraCobertura.deleteMany({ where: { jornadaId: fds.id } });
  await prisma.regraCobertura.createMany({
    data: [
      { jornadaId: fds.id, diasSemana: [5], horaInicio: "19:00", horaFim: "23:59" },
      { jornadaId: fds.id, diasSemana: [6, 0], horaInicio: "00:00", horaFim: "23:59" },
      { jornadaId: fds.id, diasSemana: [1], horaInicio: "00:00", horaFim: "07:00" },
    ],
  });

  // offset = 0 na Semana, offset = 2 no Fim de semana — a correção do bug
  // dos sete dias corridos do processo anterior.
  await prisma.jornadaRodizio.upsert({
    where: { jornadaId_timeId: { jornadaId: semana.id, timeId: time.id } },
    update: { offset: 0 },
    create: { jornadaId: semana.id, timeId: time.id, offset: 0 },
  });
  await prisma.jornadaRodizio.upsert({
    where: { jornadaId_timeId: { jornadaId: fds.id, timeId: time.id } },
    update: { offset: 2 },
    create: { jornadaId: fds.id, timeId: time.id, offset: 2 },
  });

  await prisma.feriado.upsert({
    where: { data: new Date("2026-10-12T00:00:00.000Z") },
    update: { estendeTurnoAnterior: true },
    create: {
      data: new Date("2026-10-12T00:00:00.000Z"),
      nome: "Nossa Senhora Aparecida",
      estendeTurnoAnterior: true,
    },
  });

  // Política de escalonamento padrão do time (PRD Fase 2, seção 5).
  // PRIMARIO e SECUNDARIO são resolvidos em tempo de execução contra o turno
  // vigente, já com as substituições aplicadas — nunca a pessoa no nível.
  const politica = await prisma.politicaEscalonamento.upsert({
    where: { id: "politica-padrao" },
    update: { severidades: ["P0", "P1"], repeticoes: 1, ativo: true },
    create: {
      id: "politica-padrao",
      nome: "Padrão Engenharia",
      severidades: ["P0", "P1"],
      jornadaId: null,
      repeticoes: 1,
      ativo: true,
    },
  });
  await prisma.nivelEscalonamento.deleteMany({ where: { politicaId: politica.id } });
  await prisma.nivelEscalonamento.createMany({
    data: [
      { politicaId: politica.id, ordem: 1, alvoTipo: "PRIMARIO", canais: ["VOZ", "SLACK"], esperaMinutos: 10, tentativasVoz: 2 },
      { politicaId: politica.id, ordem: 2, alvoTipo: "SECUNDARIO", canais: ["VOZ", "SLACK"], esperaMinutos: 10, tentativasVoz: 2 },
      {
        politicaId: politica.id,
        ordem: 3,
        alvoTipo: "PESSOA",
        alvoPessoaId: porEmail.get("lucas.wuerdig@appmax.com.br")!,
        canais: ["VOZ", "SLACK"],
        esperaMinutos: 10,
        tentativasVoz: 2,
      },
      {
        politicaId: politica.id,
        ordem: 4,
        alvoTipo: "CANAL_SLACK",
        alvoCanal: "#eng-plantao-critico",
        canais: ["SLACK"],
        esperaMinutos: 0,
        tentativasVoz: 0,
      },
    ],
  });

  console.log("Seed concluído: 11 pessoas, 1 time, 5 duplas, 2 jornadas, 1 feriado, 1 política de escalonamento.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
