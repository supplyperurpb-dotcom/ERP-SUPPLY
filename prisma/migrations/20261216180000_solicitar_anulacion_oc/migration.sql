-- AlterTable
ALTER TABLE "ordenes_compra" ADD COLUMN     "anulacionSolicitada" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "anulacionSolicitadaPorId" TEXT,
ADD COLUMN     "anulacionSolicitadaFecha" TIMESTAMP(3);
