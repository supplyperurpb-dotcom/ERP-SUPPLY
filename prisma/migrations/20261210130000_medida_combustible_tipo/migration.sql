-- CreateEnum
CREATE TYPE "TipoCombustible" AS ENUM ('DIESEL', 'GASOHOL');

-- AlterTable
ALTER TABLE "medidas_combustible" ADD COLUMN "tipoCombustible" "TipoCombustible" NOT NULL;
