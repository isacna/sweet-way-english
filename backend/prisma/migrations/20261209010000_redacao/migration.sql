-- CreateEnum
CREATE TYPE "StatusRedacao" AS ENUM ('rascunho', 'enviada', 'corrigida');

-- CreateTable
CREATE TABLE "PropostaRedacao" (
    "id" SERIAL NOT NULL,
    "slug" TEXT NOT NULL,
    "nivelCodigo" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "titulo" TEXT NOT NULL,
    "enunciado" TEXT NOT NULL,
    "instrucoes" JSONB NOT NULL,
    "minPalavras" INTEGER NOT NULL,
    "maxPalavras" INTEGER NOT NULL,
    "status" "StatusConteudo" NOT NULL DEFAULT 'revisao',
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PropostaRedacao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Redacao" (
    "id" SERIAL NOT NULL,
    "usuarioId" INTEGER NOT NULL,
    "propostaId" INTEGER NOT NULL,
    "texto" TEXT NOT NULL,
    "palavras" INTEGER NOT NULL,
    "status" "StatusRedacao" NOT NULL DEFAULT 'rascunho',
    "enviadaEm" TIMESTAMP(3),
    "corrigidaEm" TIMESTAMP(3),
    "corretoraId" INTEGER,
    "notaConteudo" INTEGER,
    "notaOrganizacao" INTEGER,
    "notaLinguagem" INTEGER,
    "comentario" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Redacao_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PropostaRedacao_slug_key" ON "PropostaRedacao"("slug");

-- CreateIndex
CREATE INDEX "PropostaRedacao_status_idx" ON "PropostaRedacao"("status");

-- CreateIndex
CREATE INDEX "Redacao_usuarioId_propostaId_idx" ON "Redacao"("usuarioId", "propostaId");

-- CreateIndex
CREATE INDEX "Redacao_propostaId_idx" ON "Redacao"("propostaId");

-- CreateIndex
CREATE INDEX "Redacao_corretoraId_idx" ON "Redacao"("corretoraId");

-- CreateIndex
CREATE INDEX "Redacao_status_enviadaEm_idx" ON "Redacao"("status", "enviadaEm");

-- AddForeignKey
ALTER TABLE "Redacao" ADD CONSTRAINT "Redacao_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Redacao" ADD CONSTRAINT "Redacao_propostaId_fkey" FOREIGN KEY ("propostaId") REFERENCES "PropostaRedacao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Redacao" ADD CONSTRAINT "Redacao_corretoraId_fkey" FOREIGN KEY ("corretoraId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

