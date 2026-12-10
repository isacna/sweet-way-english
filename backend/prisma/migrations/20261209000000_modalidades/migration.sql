-- CreateEnum
CREATE TYPE "TipoConjunto" AS ENUM ('nivelamento', 'pratica', 'simulado');

-- AlterTable
ALTER TABLE "PerfilAprendiz" ADD COLUMN     "pontoPartidaModuloId" INTEGER;

-- CreateTable
CREATE TABLE "Conjunto" (
    "id" SERIAL NOT NULL,
    "tipo" "TipoConjunto" NOT NULL,
    "slug" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "titulo" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "nivelCodigo" TEXT,
    "habilidade" TEXT,
    "minutos" INTEGER NOT NULL,
    "tempoLimiteMin" INTEGER,
    "secoes" JSONB NOT NULL,
    "status" "StatusConteudo" NOT NULL DEFAULT 'revisao',
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Conjunto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ItemConjunto" (
    "id" SERIAL NOT NULL,
    "conjuntoId" INTEGER NOT NULL,
    "ordem" INTEGER NOT NULL,
    "secao" TEXT NOT NULL,
    "tipo" "TipoExercicio" NOT NULL,
    "enunciado" TEXT NOT NULL,
    "conteudo" JSONB NOT NULL,
    "gabarito" JSONB NOT NULL,
    "explicacao" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ItemConjunto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TentativaConjunto" (
    "id" SERIAL NOT NULL,
    "usuarioId" INTEGER NOT NULL,
    "conjuntoId" INTEGER NOT NULL,
    "itemIds" JSONB NOT NULL,
    "respostas" JSONB,
    "percentual" INTEGER,
    "porSecao" JSONB,
    "resultado" JSONB,
    "prazoEm" TIMESTAMP(3),
    "noTempo" BOOLEAN,
    "iniciadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finalizadaEm" TIMESTAMP(3),

    CONSTRAINT "TentativaConjunto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Conjunto_slug_key" ON "Conjunto"("slug");

-- CreateIndex
CREATE INDEX "Conjunto_tipo_status_idx" ON "Conjunto"("tipo", "status");

-- CreateIndex
CREATE INDEX "ItemConjunto_conjuntoId_idx" ON "ItemConjunto"("conjuntoId");

-- CreateIndex
CREATE INDEX "TentativaConjunto_usuarioId_conjuntoId_idx" ON "TentativaConjunto"("usuarioId", "conjuntoId");

-- CreateIndex
CREATE INDEX "TentativaConjunto_conjuntoId_idx" ON "TentativaConjunto"("conjuntoId");

-- CreateIndex
CREATE INDEX "PerfilAprendiz_pontoPartidaModuloId_idx" ON "PerfilAprendiz"("pontoPartidaModuloId");

-- AddForeignKey
ALTER TABLE "PerfilAprendiz" ADD CONSTRAINT "PerfilAprendiz_pontoPartidaModuloId_fkey" FOREIGN KEY ("pontoPartidaModuloId") REFERENCES "Modulo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ItemConjunto" ADD CONSTRAINT "ItemConjunto_conjuntoId_fkey" FOREIGN KEY ("conjuntoId") REFERENCES "Conjunto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TentativaConjunto" ADD CONSTRAINT "TentativaConjunto_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TentativaConjunto" ADD CONSTRAINT "TentativaConjunto_conjuntoId_fkey" FOREIGN KEY ("conjuntoId") REFERENCES "Conjunto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

