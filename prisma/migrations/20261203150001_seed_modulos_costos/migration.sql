-- Seed: catálogo inicial de Módulos Costos (pedido explícito, 2026-12-03),
-- que reemplaza a Campo/Fundo (tipo CAMPO) en todos los formularios que lo
-- usaban salvo Acopio (que no lo usaba) — separa "Achirana M 01-02-03" y
-- "San Antonio M 01-02-04" en un valor por módulo.
INSERT INTO "lista_valores" ("id", "tipo", "nombre", "orden", "updatedAt") VALUES
  (gen_random_uuid()::text, 'MODULOS_COSTOS', 'Achirana M01', 0, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'MODULOS_COSTOS', 'Achirana M02', 1, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'MODULOS_COSTOS', 'Achirana M03', 2, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'MODULOS_COSTOS', 'Achirana M04', 3, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'MODULOS_COSTOS', 'San Antonio M01', 4, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'MODULOS_COSTOS', 'San Antonio M02', 5, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'MODULOS_COSTOS', 'San Antonio M03 Org.', 6, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'MODULOS_COSTOS', 'San Antonio M04', 7, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'MODULOS_COSTOS', 'Packing', 8, CURRENT_TIMESTAMP);
