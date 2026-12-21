-- Auditoría de seguridad (2026-12-20): Row Level Security estaba
-- deshabilitado en TODAS las tablas del esquema public — se confirmó que
-- la clave anon (pública, va en cada página servida al navegador) podía
-- leer datos reales de usuarios, ordenes_compra y proveedores vía la API
-- REST de Supabase, sin pasar por ningún login ni control de acceso de
-- la propia app.
--
-- Esta migración solo ACTIVA RLS, sin crear ninguna política — Prisma
-- se conecta como el rol "postgres.<proyecto>" (ver DATABASE_URL), que
-- en Supabase tiene BYPASSRLS por defecto, así que la app sigue
-- funcionando exactamente igual. Lo único que cambia es que los roles
-- anon/authenticated (los que usa la API REST pública) dejan de poder
-- leer o escribir NADA, porque una tabla con RLS activado y CERO
-- políticas deniega todo acceso a cualquier rol sin BYPASSRLS — que es
-- exactamente lo que se quiere, ya que esta app nunca usa la API REST
-- de Supabase para datos (ver lib/db/prisma.ts y lib/auth/*, todo pasa
-- por Prisma; Supabase JS solo se usa para Auth y Storage).
ALTER TABLE "public"."almacenes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."aprobaciones" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."aprobadores_area" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."aprobadores_especiales" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."asignaciones_rol" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."avances_servicio_item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."camiones" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."clientes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."conductores" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."consumo_almacen_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."consumo_almacen_sustentos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."consumos_almacen" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."despachos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."despachos_industrial" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."devolucion_almacen_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."devoluciones_almacen" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."embarque_pallets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."embarques" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."facturacion_exportacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."familias" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."formatos_exportacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."grupos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."guia_remision_detalles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."guias_remision" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."historical_billing" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."import_history" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ingreso_almacen_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ingreso_fruta_bandeja_pesos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ingreso_fruta_pallets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ingreso_industrial_pallets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ingresos_almacen" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ingresos_fruta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ingresos_industrial" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."items_registro_avance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."lista_valores" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."logs_auditoria" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."medidas_combustible" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."medidas_combustible_sustentos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."movimientos_stock" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."orden_compra_entregas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."orden_compra_firmas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."orden_compra_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."orden_compra_sustentos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ordenes_compra" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."packing_list_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."packing_lists" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."pallets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."pallets_industrial" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."permisos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."presupuesto_cosecha_semana" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."presupuesto_cosecha_variedad" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."price_history" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."price_records" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."proveedores" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."rechazo_correos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."rechazo_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."registros_avance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."reglas_aprobacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."retirador_almacen_permitidos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."retiradores_autorizados" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."roles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."separacion_pallet_lineas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."separaciones_pallet_industrial" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."servicios_gestionados" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."skus" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."solicitud_despacho_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."solicitud_pedido_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."solicitudes_despacho" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."solicitudes_pedido" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."stock_camara" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."subfamilias" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."sustentos_registro_avance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."tarjas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."tarjas_industrial" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."tipos_bandeja" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."tipos_pallet" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."traslado_almacen_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."traslados_almacen" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."usuario_acceso_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."usuarios" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."vehiculos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."vehiculos_transporte" ENABLE ROW LEVEL SECURITY;
