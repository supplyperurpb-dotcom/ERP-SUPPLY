import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { prisma } from "@/lib/db/prisma";
import { getUsuarioActual } from "@/lib/auth/session";
import {
  areaRestringidaParaJalarSolped,
  calcularSolicitudesConPendientes,
  esComprador,
  puedeCrearOrdenAbierta,
  siguienteNumeroOrden,
} from "@/lib/compras";
import { obtenerValoresActivos } from "@/lib/listas";
import { NOMBRE_ORDEN, type CategoriaCompraCodigo, type TipoOrdenCodigo } from "@/lib/constants/compras";
import { OrdenCompraForm } from "./orden-compra-form";

export default async function NuevaOrdenCompraPage({
  searchParams,
}: {
  searchParams: Promise<{ categoria?: string; tipo?: string; solicitudId?: string }>;
}) {
  const usuario = await getUsuarioActual();
  if (!usuario || !esComprador(usuario)) redirect("/logistica/ordenes-compra");

  const { categoria, tipo, solicitudId } = await searchParams;
  const categoriaSeleccionada: CategoriaCompraCodigo = categoria === "SERVICIO" ? "SERVICIO" : "COMPRA";
  const tipoOrden: TipoOrdenCodigo = tipo === "ABIERTA" ? "ABIERTA" : "ESTANDAR";
  if (tipoOrden === "ABIERTA" && !puedeCrearOrdenAbierta(usuario)) redirect("/logistica/ordenes-compra");

  const [solicitudes, proveedores, existentes, centrosCosto, condicionesPago] = await Promise.all([
    calcularSolicitudesConPendientes(prisma, categoriaSeleccionada, areaRestringidaParaJalarSolped(usuario)),
    prisma.proveedor.findMany({ where: { activo: true }, orderBy: { razonSocial: "asc" } }),
    // Correlativo COMPARTIDO entre OC y OS (pedido explícito, 2026-11-27):
    // ya no se filtra por categoría.
    prisma.ordenCompra.findMany({ select: { numero: true } }),
    obtenerValoresActivos("CENTRO_COSTO"),
    obtenerValoresActivos("CONDICION_PAGO"),
  ]);
  // Solo un adelanto: el número real se asigna recién al guardar (dentro
  // de la misma transacción) para no pisarse si dos personas crean una
  // orden al mismo tiempo. Si eso llega a pasar, el guardado igual asigna
  // el correlativo correcto aunque no coincida exactamente con este preview.
  const numeroTentativo = siguienteNumeroOrden(existentes.map((o) => o.numero), categoriaSeleccionada);

  return (
    <div>
      <PageHeader
        titulo={`Nueva ${NOMBRE_ORDEN[categoriaSeleccionada].toLowerCase()} ${tipoOrden === "ABIERTA" ? "abierta" : "estándar"} — ${numeroTentativo}`}
        descripcion="Selecciona ítems pendientes de una o varias solicitudes aprobadas, ingresa precios y genera la orden para un proveedor. Solo se listan solicitudes de esta misma categoría."
      />
      <OrdenCompraForm
        solicitudes={solicitudes}
        categoria={categoriaSeleccionada}
        tipoOrden={tipoOrden}
        solicitudIdInicial={solicitudId}
        proveedores={proveedores.map((p) => ({
          id: p.id,
          razonSocial: p.razonSocial,
          ruc: p.tipoDocumento === "RUC" ? p.numeroDocumento : "",
          condicionPago: p.condicionPago,
        }))}
        centrosCosto={centrosCosto}
        condicionesPago={condicionesPago}
      />
    </div>
  );
}
