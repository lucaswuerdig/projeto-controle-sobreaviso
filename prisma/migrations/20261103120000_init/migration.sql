-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Regime" AS ENUM ('CLT', 'PJ', 'COOPERADO');

-- CreateEnum
CREATE TYPE "Papel" AS ENUM ('ADMIN', 'MEMBER');

-- CreateEnum
CREATE TYPE "TurnoStatus" AS ENUM ('PLANEJADO', 'EM_ANDAMENTO', 'CONCLUIDO');

-- CreateEnum
CREATE TYPE "PapelTurno" AS ENUM ('PRIMARIO', 'SECUNDARIO');

-- CreateEnum
CREATE TYPE "MotivoSubstituicao" AS ENUM ('FERIAS', 'TROCA', 'FOLGA', 'ATESTADO', 'OUTRO');

-- CreateEnum
CREATE TYPE "OrigemAcionamento" AS ENUM ('MANUAL', 'API', 'SLACK');

-- CreateEnum
CREATE TYPE "Severidade" AS ENUM ('P0', 'P1', 'P2', 'P3');

-- CreateEnum
CREATE TYPE "AcionamentoStatus" AS ENUM ('ABERTO', 'RECONHECIDO', 'ENCERRADO');

-- CreateEnum
CREATE TYPE "AcionamentoEventoTipo" AS ENUM ('CRIADO', 'NOTIFICADO', 'ACK', 'ESCALADO', 'ENCERRADO');

-- CreateEnum
CREATE TYPE "FechamentoStatus" AS ENUM ('ABERTO', 'FECHADO');

-- CreateTable
CREATE TABLE "Pessoa" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "telefone" TEXT,
    "regime" "Regime" NOT NULL DEFAULT 'CLT',
    "papel" "Papel" NOT NULL DEFAULT 'MEMBER',
    "ativo" BOOLEAN NOT NULL DEFAULT false,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Pessoa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Time" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Time_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TimeMembro" (
    "timeId" TEXT NOT NULL,
    "pessoaId" TEXT NOT NULL,

    CONSTRAINT "TimeMembro_pkey" PRIMARY KEY ("timeId","pessoaId")
);

-- CreateTable
CREATE TABLE "Jornada" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
    "handoffDiaSemana" INTEGER NOT NULL,
    "handoffHora" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Jornada_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RegraCobertura" (
    "id" TEXT NOT NULL,
    "jornadaId" TEXT NOT NULL,
    "diasSemana" INTEGER[],
    "horaInicio" TEXT NOT NULL,
    "horaFim" TEXT NOT NULL,

    CONSTRAINT "RegraCobertura_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Dupla" (
    "id" TEXT NOT NULL,
    "timeId" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "primarioId" TEXT NOT NULL,
    "secundarioId" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Dupla_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JornadaRodizio" (
    "id" TEXT NOT NULL,
    "jornadaId" TEXT NOT NULL,
    "timeId" TEXT NOT NULL,
    "offset" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "JornadaRodizio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Turno" (
    "id" TEXT NOT NULL,
    "jornadaId" TEXT NOT NULL,
    "duplaId" TEXT NOT NULL,
    "primarioId" TEXT NOT NULL,
    "secundarioId" TEXT NOT NULL,
    "inicio" TIMESTAMP(3) NOT NULL,
    "fim" TIMESTAMP(3) NOT NULL,
    "cicloId" TEXT NOT NULL,
    "status" "TurnoStatus" NOT NULL DEFAULT 'PLANEJADO',

    CONSTRAINT "Turno_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Substituicao" (
    "id" TEXT NOT NULL,
    "turnoId" TEXT NOT NULL,
    "papel" "PapelTurno" NOT NULL,
    "pessoaSaiuId" TEXT NOT NULL,
    "pessoaEntrouId" TEXT NOT NULL,
    "inicio" TIMESTAMP(3) NOT NULL,
    "fim" TIMESTAMP(3) NOT NULL,
    "motivo" "MotivoSubstituicao" NOT NULL,
    "observacao" TEXT,
    "criadoPorId" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Substituicao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Feriado" (
    "id" TEXT NOT NULL,
    "data" DATE NOT NULL,
    "nome" TEXT NOT NULL,
    "estendeTurnoAnterior" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Feriado_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Acionamento" (
    "id" TEXT NOT NULL,
    "turnoId" TEXT NOT NULL,
    "pessoaId" TEXT,
    "origem" "OrigemAcionamento" NOT NULL DEFAULT 'MANUAL',
    "severidade" "Severidade" NOT NULL,
    "titulo" TEXT NOT NULL,
    "descricao" TEXT,
    "abertoEm" TIMESTAMP(3) NOT NULL,
    "reconhecidoEm" TIMESTAMP(3),
    "reconhecidoPorId" TEXT,
    "encerradoEm" TIMESTAMP(3),
    "status" "AcionamentoStatus" NOT NULL DEFAULT 'ENCERRADO',

    CONSTRAINT "Acionamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcionamentoEvento" (
    "id" TEXT NOT NULL,
    "acionamentoId" TEXT NOT NULL,
    "tipo" "AcionamentoEventoTipo" NOT NULL,
    "pessoaId" TEXT,
    "nivel" INTEGER,
    "canal" TEXT,
    "ocorridoEm" TIMESTAMP(3) NOT NULL,
    "payload" JSONB,

    CONSTRAINT "AcionamentoEvento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FechamentoMes" (
    "id" TEXT NOT NULL,
    "mes" TEXT NOT NULL,
    "status" "FechamentoStatus" NOT NULL DEFAULT 'ABERTO',
    "fechadoEm" TIMESTAMP(3),
    "fechadoPorId" TEXT,
    "reabertoEm" TIMESTAMP(3),
    "reabertoPorId" TEXT,

    CONSTRAINT "FechamentoMes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Pessoa_email_key" ON "Pessoa"("email");

-- CreateIndex
CREATE UNIQUE INDEX "JornadaRodizio_jornadaId_timeId_key" ON "JornadaRodizio"("jornadaId", "timeId");

-- CreateIndex
CREATE INDEX "Turno_inicio_fim_idx" ON "Turno"("inicio", "fim");

-- CreateIndex
CREATE INDEX "Turno_jornadaId_inicio_idx" ON "Turno"("jornadaId", "inicio");

-- CreateIndex
CREATE INDEX "Substituicao_turnoId_idx" ON "Substituicao"("turnoId");

-- CreateIndex
CREATE UNIQUE INDEX "Feriado_data_key" ON "Feriado"("data");

-- CreateIndex
CREATE INDEX "Acionamento_turnoId_idx" ON "Acionamento"("turnoId");

-- CreateIndex
CREATE INDEX "Acionamento_abertoEm_idx" ON "Acionamento"("abertoEm");

-- CreateIndex
CREATE UNIQUE INDEX "FechamentoMes_mes_key" ON "FechamentoMes"("mes");

-- AddForeignKey
ALTER TABLE "TimeMembro" ADD CONSTRAINT "TimeMembro_timeId_fkey" FOREIGN KEY ("timeId") REFERENCES "Time"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeMembro" ADD CONSTRAINT "TimeMembro_pessoaId_fkey" FOREIGN KEY ("pessoaId") REFERENCES "Pessoa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RegraCobertura" ADD CONSTRAINT "RegraCobertura_jornadaId_fkey" FOREIGN KEY ("jornadaId") REFERENCES "Jornada"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dupla" ADD CONSTRAINT "Dupla_timeId_fkey" FOREIGN KEY ("timeId") REFERENCES "Time"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dupla" ADD CONSTRAINT "Dupla_primarioId_fkey" FOREIGN KEY ("primarioId") REFERENCES "Pessoa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dupla" ADD CONSTRAINT "Dupla_secundarioId_fkey" FOREIGN KEY ("secundarioId") REFERENCES "Pessoa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JornadaRodizio" ADD CONSTRAINT "JornadaRodizio_jornadaId_fkey" FOREIGN KEY ("jornadaId") REFERENCES "Jornada"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JornadaRodizio" ADD CONSTRAINT "JornadaRodizio_timeId_fkey" FOREIGN KEY ("timeId") REFERENCES "Time"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Turno" ADD CONSTRAINT "Turno_jornadaId_fkey" FOREIGN KEY ("jornadaId") REFERENCES "Jornada"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Turno" ADD CONSTRAINT "Turno_duplaId_fkey" FOREIGN KEY ("duplaId") REFERENCES "Dupla"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Turno" ADD CONSTRAINT "Turno_primarioId_fkey" FOREIGN KEY ("primarioId") REFERENCES "Pessoa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Turno" ADD CONSTRAINT "Turno_secundarioId_fkey" FOREIGN KEY ("secundarioId") REFERENCES "Pessoa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Substituicao" ADD CONSTRAINT "Substituicao_turnoId_fkey" FOREIGN KEY ("turnoId") REFERENCES "Turno"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Substituicao" ADD CONSTRAINT "Substituicao_pessoaSaiuId_fkey" FOREIGN KEY ("pessoaSaiuId") REFERENCES "Pessoa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Substituicao" ADD CONSTRAINT "Substituicao_pessoaEntrouId_fkey" FOREIGN KEY ("pessoaEntrouId") REFERENCES "Pessoa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Substituicao" ADD CONSTRAINT "Substituicao_criadoPorId_fkey" FOREIGN KEY ("criadoPorId") REFERENCES "Pessoa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Acionamento" ADD CONSTRAINT "Acionamento_turnoId_fkey" FOREIGN KEY ("turnoId") REFERENCES "Turno"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Acionamento" ADD CONSTRAINT "Acionamento_pessoaId_fkey" FOREIGN KEY ("pessoaId") REFERENCES "Pessoa"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Acionamento" ADD CONSTRAINT "Acionamento_reconhecidoPorId_fkey" FOREIGN KEY ("reconhecidoPorId") REFERENCES "Pessoa"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcionamentoEvento" ADD CONSTRAINT "AcionamentoEvento_acionamentoId_fkey" FOREIGN KEY ("acionamentoId") REFERENCES "Acionamento"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FechamentoMes" ADD CONSTRAINT "FechamentoMes_fechadoPorId_fkey" FOREIGN KEY ("fechadoPorId") REFERENCES "Pessoa"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FechamentoMes" ADD CONSTRAINT "FechamentoMes_reabertoPorId_fkey" FOREIGN KEY ("reabertoPorId") REFERENCES "Pessoa"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Constraints de domínio que o Prisma não expressa no schema:

-- Pessoa não pode ser primário e secundário da mesma dupla (V1)
ALTER TABLE "Dupla" ADD CONSTRAINT "dupla_primario_diferente_secundario"
  CHECK ("primarioId" <> "secundarioId");

-- Não podem existir dois turnos da MESMA jornada com interseção de intervalo (V5)
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "Turno" ADD CONSTRAINT "turno_sem_sobreposicao_na_jornada"
  EXCLUDE USING gist ("jornadaId" WITH =, tstzrange("inicio", "fim") WITH &&);
