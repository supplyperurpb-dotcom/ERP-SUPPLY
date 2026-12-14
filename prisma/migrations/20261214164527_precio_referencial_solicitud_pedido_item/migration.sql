-- AlterTable
ALTER TABLE "solicitud_pedido_items" ADD COLUMN "precioPonderadoOriginal" DECIMAL(14,4),
ADD COLUMN "precioReferencial" DECIMAL(14,4),
ADD COLUMN "valorizadoReferencial" DECIMAL(14,2);
