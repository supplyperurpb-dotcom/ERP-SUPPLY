-- AlterTable
ALTER TABLE "lista_valores" ADD COLUMN "campo" TEXT,
ADD COLUMN "modulo" TEXT;

-- Backfill: separa el "nombre" ya sembrado del catálogo Módulos Costos
-- (ver 20261203150001_seed_modulos_costos) en sus 2 partes (Campo y
-- Módulo) — pedido explícito, 2026-12-03.
UPDATE "lista_valores" SET "campo" = 'Achirana', "modulo" = 'M01' WHERE "tipo" = 'MODULOS_COSTOS' AND "nombre" = 'Achirana M01';
UPDATE "lista_valores" SET "campo" = 'Achirana', "modulo" = 'M02' WHERE "tipo" = 'MODULOS_COSTOS' AND "nombre" = 'Achirana M02';
UPDATE "lista_valores" SET "campo" = 'Achirana', "modulo" = 'M03' WHERE "tipo" = 'MODULOS_COSTOS' AND "nombre" = 'Achirana M03';
UPDATE "lista_valores" SET "campo" = 'Achirana', "modulo" = 'M04' WHERE "tipo" = 'MODULOS_COSTOS' AND "nombre" = 'Achirana M04';
UPDATE "lista_valores" SET "campo" = 'San Antonio', "modulo" = 'M01' WHERE "tipo" = 'MODULOS_COSTOS' AND "nombre" = 'San Antonio M01';
UPDATE "lista_valores" SET "campo" = 'San Antonio', "modulo" = 'M02' WHERE "tipo" = 'MODULOS_COSTOS' AND "nombre" = 'San Antonio M02';
UPDATE "lista_valores" SET "campo" = 'San Antonio', "modulo" = 'M03 Org.' WHERE "tipo" = 'MODULOS_COSTOS' AND "nombre" = 'San Antonio M03 Org.';
UPDATE "lista_valores" SET "campo" = 'San Antonio', "modulo" = 'M04' WHERE "tipo" = 'MODULOS_COSTOS' AND "nombre" = 'San Antonio M04';
UPDATE "lista_valores" SET "campo" = 'Packing', "modulo" = NULL WHERE "tipo" = 'MODULOS_COSTOS' AND "nombre" = 'Packing';
