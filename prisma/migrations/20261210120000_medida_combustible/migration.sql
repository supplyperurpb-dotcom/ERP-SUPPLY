-- CreateTable
CREATE TABLE "medidas_combustible" (
    "id" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "almacenId" TEXT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "hora" TEXT NOT NULL,
    "fechaContabilizacion" TIMESTAMP(3) NOT NULL,
    "medidaCm" DECIMAL(8,2) NOT NULL,
    "creadoPorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "medidas_combustible_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "medidas_combustible_numero_key" ON "medidas_combustible"("numero");

-- CreateIndex
CREATE INDEX "medidas_combustible_almacenId_idx" ON "medidas_combustible"("almacenId");

-- AddForeignKey
ALTER TABLE "medidas_combustible" ADD CONSTRAINT "medidas_combustible_almacenId_fkey" FOREIGN KEY ("almacenId") REFERENCES "almacenes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
