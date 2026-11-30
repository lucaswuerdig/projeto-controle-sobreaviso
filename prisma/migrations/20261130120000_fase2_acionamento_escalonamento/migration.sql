-- CreateEnum
CREATE TYPE "Alcance" AS ENUM ('UM', 'VARIOS', 'TODOS', 'DESCONHECIDO');

-- CreateEnum
CREATE TYPE "RespostaSimNao" AS ENUM ('SIM', 'NAO', 'DESCONHECIDO');

-- CreateEnum
CREATE TYPE "AlvoTipo" AS ENUM ('PRIMARIO', 'SECUNDARIO', 'PESSOA', 'CANAL_SLACK');

-- CreateEnum
CREATE TYPE "CanalNotificacao" AS ENUM ('VOZ', 'SMS', 'WHATSAPP', 'PUSH', 'SLACK');

-- CreateEnum
CREATE TYPE "TentativaStatus" AS ENUM ('ENVIANDO', 'ENTREGUE', 'ATENDIDA', 'NAO_ATENDIDA', 'OCUPADO', 'CAIXA_POSTAL', 'FALHOU');

-- AlterEnum
ALTER TYPE "AcionamentoStatus" ADD VALUE 'NAO_ATENDIDO';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AcionamentoEventoTipo" ADD VALUE 'REABERTO';
ALTER TYPE "AcionamentoEventoTipo" ADD VALUE 'ESGOTADO';
ALTER TYPE "AcionamentoEventoTipo" ADD VALUE 'FALHA_NOTIFICACAO';

-- DropForeignKey
ALTER TABLE "Acionamento" DROP CONSTRAINT "Acionamento_turnoId_fkey";

-- AlterTable
ALTER TABLE "Pessoa" ADD COLUMN     "podeAcionar" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Acionamento" ADD COLUMN     "abertoPorEmail" TEXT,
ADD COLUMN     "abertoPorId" TEXT,
ADD COLUMN     "alcance" "Alcance",
ADD COLUMN     "clienteAfetado" TEXT,
ADD COLUMN     "comoReproduzir" TEXT,
ADD COLUMN     "contexto" TEXT,
ADD COLUMN     "dedupKey" TEXT,
ADD COLUMN     "desdeQuando" TIMESTAMP(3),
ADD COLUMN     "jaTentou" TEXT,
ADD COLUMN     "nivelAtual" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "perdaFinanceira" "RespostaSimNao",
ADD COLUMN     "politicaId" TEXT,
ADD COLUMN     "proximaEscalacaoEm" TIMESTAMP(3),
ADD COLUMN     "repeticaoAtual" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "slackChannelId" TEXT,
ADD COLUMN     "slackMessageTs" TEXT,
ADD COLUMN     "tentativaVozAtual" INTEGER NOT NULL DEFAULT 0,
ALTER COLUMN "turnoId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "PoliticaEscalonamento" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "severidades" "Severidade"[],
    "jornadaId" TEXT,
    "repeticoes" INTEGER NOT NULL DEFAULT 1,
    "ativo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "PoliticaEscalonamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NivelEscalonamento" (
    "id" TEXT NOT NULL,
    "politicaId" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "alvoTipo" "AlvoTipo" NOT NULL,
    "alvoPessoaId" TEXT,
    "alvoCanal" TEXT,
    "canais" "CanalNotificacao"[],
    "esperaMinutos" INTEGER NOT NULL,
    "tentativasVoz" INTEGER NOT NULL DEFAULT 2,

    CONSTRAINT "NivelEscalonamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TentativaNotificacao" (
    "id" TEXT NOT NULL,
    "acionamentoId" TEXT NOT NULL,
    "nivel" INTEGER NOT NULL,
    "pessoaId" TEXT,
    "canal" "CanalNotificacao" NOT NULL,
    "provider" TEXT NOT NULL,
    "providerMessageId" TEXT,
    "status" "TentativaStatus" NOT NULL,
    "enviadoEm" TIMESTAMP(3) NOT NULL,
    "finalizadoEm" TIMESTAMP(3),
    "erro" TEXT,

    CONSTRAINT "TentativaNotificacao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventoWebhook" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "chave" TEXT NOT NULL,
    "recebidoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventoWebhook_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NivelEscalonamento_politicaId_ordem_key" ON "NivelEscalonamento"("politicaId", "ordem");

-- CreateIndex
CREATE INDEX "TentativaNotificacao_acionamentoId_idx" ON "TentativaNotificacao"("acionamentoId");

-- CreateIndex
CREATE INDEX "TentativaNotificacao_provider_providerMessageId_idx" ON "TentativaNotificacao"("provider", "providerMessageId");

-- CreateIndex
CREATE UNIQUE INDEX "EventoWebhook_provider_chave_key" ON "EventoWebhook"("provider", "chave");

-- CreateIndex
CREATE INDEX "Acionamento_proximaEscalacaoEm_idx" ON "Acionamento"("proximaEscalacaoEm");

-- CreateIndex
CREATE INDEX "Acionamento_dedupKey_idx" ON "Acionamento"("dedupKey");

-- AddForeignKey
ALTER TABLE "Acionamento" ADD CONSTRAINT "Acionamento_turnoId_fkey" FOREIGN KEY ("turnoId") REFERENCES "Turno"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Acionamento" ADD CONSTRAINT "Acionamento_abertoPorId_fkey" FOREIGN KEY ("abertoPorId") REFERENCES "Pessoa"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Acionamento" ADD CONSTRAINT "Acionamento_politicaId_fkey" FOREIGN KEY ("politicaId") REFERENCES "PoliticaEscalonamento"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PoliticaEscalonamento" ADD CONSTRAINT "PoliticaEscalonamento_jornadaId_fkey" FOREIGN KEY ("jornadaId") REFERENCES "Jornada"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NivelEscalonamento" ADD CONSTRAINT "NivelEscalonamento_politicaId_fkey" FOREIGN KEY ("politicaId") REFERENCES "PoliticaEscalonamento"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NivelEscalonamento" ADD CONSTRAINT "NivelEscalonamento_alvoPessoaId_fkey" FOREIGN KEY ("alvoPessoaId") REFERENCES "Pessoa"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TentativaNotificacao" ADD CONSTRAINT "TentativaNotificacao_acionamentoId_fkey" FOREIGN KEY ("acionamentoId") REFERENCES "Acionamento"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TentativaNotificacao" ADD CONSTRAINT "TentativaNotificacao_pessoaId_fkey" FOREIGN KEY ("pessoaId") REFERENCES "Pessoa"("id") ON DELETE SET NULL ON UPDATE CASCADE;

