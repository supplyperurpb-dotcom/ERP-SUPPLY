-- CreateTable
CREATE TABLE "consumo_almacen_sustentos" (
    "id" TEXT NOT NULL,
    "consumoAlmacenId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "archivo" TEXT NOT NULL,
    "nombreArchivo" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "consumo_almacen_sustentos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "consumo_almacen_sustentos_consumoAlmacenId_idx" ON "consumo_almacen_sustentos"("consumoAlmacenId");

-- AddForeignKey
ALTER TABLE "consumo_almacen_sustentos" ADD CONSTRAINT "consumo_almacen_sustentos_consumoAlmacenId_fkey" FOREIGN KEY ("consumoAlmacenId") REFERENCES "consumos_almacen"("id") ON DELETE CASCADE ON UPDATE CASCADE;
