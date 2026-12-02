-- AlterTable
ALTER TABLE "pallets_industrial" ADD COLUMN "separacionId" TEXT;

-- CreateTable
CREATE TABLE "separaciones_pallet_industrial" (
    "id" TEXT NOT NULL,
    "palletOrigenId" TEXT NOT NULL,
    "creadoPorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "separaciones_pallet_industrial_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "separacion_pallet_lineas" (
    "id" TEXT NOT NULL,
    "separacionId" TEXT NOT NULL,
    "palletId" TEXT NOT NULL,
    "variedad" TEXT NOT NULL,
    "fechaCosecha" TIMESTAMP(3) NOT NULL,
    "tipoProducto" TEXT NOT NULL,
    "tipoPalletId" TEXT,
    "tipoBandejaId" TEXT NOT NULL,
    "cantidadBandejas" INTEGER NOT NULL,
    "pesoBrutoTotalKg" DECIMAL(10,3) NOT NULL,
    "pesoTaraTotalKg" DECIMAL(10,3) NOT NULL,
    "pesoNetoKg" DECIMAL(10,3) NOT NULL,
    "pesoNetoGrKg" DECIMAL(10,3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "separacion_pallet_lineas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "separaciones_pallet_industrial_palletOrigenId_key" ON "separaciones_pallet_industrial"("palletOrigenId");

-- CreateIndex
CREATE INDEX "separacion_pallet_lineas_separacionId_idx" ON "separacion_pallet_lineas"("separacionId");

-- CreateIndex
CREATE INDEX "separacion_pallet_lineas_palletId_idx" ON "separacion_pallet_lineas"("palletId");

-- AddForeignKey
ALTER TABLE "pallets_industrial" ADD CONSTRAINT "pallets_industrial_separacionId_fkey" FOREIGN KEY ("separacionId") REFERENCES "separaciones_pallet_industrial"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "separaciones_pallet_industrial" ADD CONSTRAINT "separaciones_pallet_industrial_palletOrigenId_fkey" FOREIGN KEY ("palletOrigenId") REFERENCES "pallets_industrial"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "separacion_pallet_lineas" ADD CONSTRAINT "separacion_pallet_lineas_separacionId_fkey" FOREIGN KEY ("separacionId") REFERENCES "separaciones_pallet_industrial"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "separacion_pallet_lineas" ADD CONSTRAINT "separacion_pallet_lineas_palletId_fkey" FOREIGN KEY ("palletId") REFERENCES "pallets_industrial"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "separacion_pallet_lineas" ADD CONSTRAINT "separacion_pallet_lineas_tipoPalletId_fkey" FOREIGN KEY ("tipoPalletId") REFERENCES "tipos_pallet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "separacion_pallet_lineas" ADD CONSTRAINT "separacion_pallet_lineas_tipoBandejaId_fkey" FOREIGN KEY ("tipoBandejaId") REFERENCES "tipos_bandeja"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
