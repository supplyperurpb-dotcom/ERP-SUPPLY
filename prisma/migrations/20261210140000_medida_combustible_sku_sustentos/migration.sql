-- AlterTable
ALTER TABLE "medidas_combustible" DROP COLUMN "tipoCombustible";
ALTER TABLE "medidas_combustible" ADD COLUMN "skuId" TEXT NOT NULL;

-- DropEnum
DROP TYPE "TipoCombustible";

-- CreateIndex
CREATE INDEX "medidas_combustible_skuId_idx" ON "medidas_combustible"("skuId");

-- AddForeignKey
ALTER TABLE "medidas_combustible" ADD CONSTRAINT "medidas_combustible_skuId_fkey" FOREIGN KEY ("skuId") REFERENCES "skus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "medidas_combustible_sustentos" (
    "id" TEXT NOT NULL,
    "medidaCombustibleId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "archivo" TEXT NOT NULL,
    "nombreArchivo" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "medidas_combustible_sustentos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "medidas_combustible_sustentos_medidaCombustibleId_numero_key" ON "medidas_combustible_sustentos"("medidaCombustibleId", "numero");

-- AddForeignKey
ALTER TABLE "medidas_combustible_sustentos" ADD CONSTRAINT "medidas_combustible_sustentos_medidaCombustibleId_fkey" FOREIGN KEY ("medidaCombustibleId") REFERENCES "medidas_combustible"("id") ON DELETE CASCADE ON UPDATE CASCADE;
