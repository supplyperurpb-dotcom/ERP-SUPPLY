-- CreateEnum
CREATE TYPE "AccesoIpEventoTipo" AS ENUM ('AUTORIZAR', 'REVOCAR');

-- CreateTable
CREATE TABLE "acceso_ip_tokens" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "etiqueta" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revocadoEn" TIMESTAMP(3),

    CONSTRAINT "acceso_ip_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acceso_ip_eventos" (
    "id" TEXT NOT NULL,
    "tokenId" TEXT NOT NULL,
    "ip" TEXT NOT NULL,
    "tipo" "AccesoIpEventoTipo" NOT NULL,
    "expiraEn" TIMESTAMP(3),
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "acceso_ip_eventos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "acceso_ip_tokens_tokenHash_key" ON "acceso_ip_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "acceso_ip_eventos_creadoEn_idx" ON "acceso_ip_eventos"("creadoEn");

-- AddForeignKey
ALTER TABLE "acceso_ip_tokens" ADD CONSTRAINT "acceso_ip_tokens_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acceso_ip_eventos" ADD CONSTRAINT "acceso_ip_eventos_tokenId_fkey" FOREIGN KEY ("tokenId") REFERENCES "acceso_ip_tokens"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Misma política de seguridad que 20261220120000_enable_rls_todas_las_tablas:
-- tablas nuevas no heredan RLS automáticamente, y estas guardan hashes de
-- tokens de acceso — dato sensible que no debe quedar expuesto vía la API
-- REST pública de Supabase (que esta app nunca usa para datos).
ALTER TABLE "public"."acceso_ip_tokens" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."acceso_ip_eventos" ENABLE ROW LEVEL SECURITY;
