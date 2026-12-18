import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { prisma } from "@/lib/db/prisma";
import { getUsuarioActual } from "@/lib/auth/session";
import { areaRestringidaParaJalarSolped, calcularSolicitudesConPendientes, ordenEditableOAnulable, puedeEditarOrden } from "@/lib/compras";
import { obtenerValoresActivos, obtenerCamposCostosAgrupados } from "@/lib/listas";
import { fechaInputValue } from "@/lib/utils";
import { NOMBRE_ORDEN, type CategoriaCompraCodigo } from "@/lib/constants/compras";
import { OrdenCompraEditarForm } from "./orden-compra-editar-form";

export default async function EditarOrdenCompraPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const orden = await prisma.ordenCompra.findUnique({
    where: { id },
    include: { items: { include: { sku: true, entregas: true } }, sustentos: { orderBy: { numero: "asc" } }, firmas: true },
  });
  if (!orden) notFound();

  const usuario = await getUsuarioActual();
  // Mismo criterio que editarOrdenCompraAction: quien la creó, o ADMIN
  // (pedido explícito, 2026-12-18: ya no cualquier Comprador) — en
  // Borrador siempre, y en PENDIENTE (pedido explícito, 2026-11-25:
  // incluso ya enviada a aprobación, no solo en Borrador) solo mientras
  // ninguna de sus firmas esté ya resuelta (ver ordenEditableOAnulable).
  const puedeEditar = !!usuario && ordenEditableOAnulable(orden) && puedeEditarOrden(usuario, orden);
  if (!puedeEditar) notFound();

  const categoria = orden.categoria as CategoriaCompraCodigo;
  // Una orden "Directa" no tiene ningún ítem con solicitudPedidoItemId —
  // ver crearOrdenCompraDirectaAction. Determina de dónde se agregan
  // productos nuevos al editar: del catálogo de SKU libre, o de lo
  // pendiente de una Solped.
  const esDirecta = orden.items.every((item) => !item.solicitudPedidoItemId);

  const [proveedores, skus, solicitudesPendientes, centrosCosto, camposCostos, condicionesPago] = await Promise.all([
    prisma.proveedor.findMany({ where: { activo: true }, orderBy: { razonSocial: "asc" } }),
    esDirecta ? prisma.sku.findMany({ where: { activo: true }, orderBy: { codigo: "asc" } }) : Promise.resolve([]),
    esDirecta ? Promise.resolve([]) : calcularSolicitudesConPendientes(prisma, categoria, areaRestringidaParaJalarSolped(usuario!)),
    esDirecta ? obtenerValoresActivos("CENTRO_COSTO") : Promise.resolve([]),
    esDirecta ? obtenerCamposCostosAgrupados() : Promise.resolve([]),
    obtenerValoresActivos("CONDICION_PAGO"),
  ]);

  return (
    <div>
      <PageHeader
        titulo={`Editar ${NOMBRE_ORDEN[categoria].toLowerCase()} — ${orden.numero}`}
        descripcion="Se puede editar mientras no esté aprobada, rechazada o anulada. Si ya estaba enviada a aprobación, al guardar vuelve a Borrador y hay que volver a enviarla. Se pueden agregar, ajustar o quitar productos."
      />
      <OrdenCompraEditarForm
        ordenId={orden.id}
        categoria={categoria}
        esDirecta={esDirecta}
        sustentos={orden.sustentos.map((s) => ({ id: s.id, numero: s.numero, nombreArchivo: s.nombreArchivo }))}
        sustentoLegado={orden.sustentos.length === 0 && orden.archivo ? { nombreArchivo: orden.nombreArchivo ?? "Ver archivo" } : null}
        proveedores={proveedores.map((p) => ({
          id: p.id,
          razonSocial: p.razonSocial,
          ruc: p.tipoDocumento === "RUC" ? p.numeroDocumento : undefined,
          condicionPago: p.condicionPago,
        }))}
        items={orden.items.map((item) => ({
          id: item.id,
          codigo: item.sku.codigo,
          descripcion: item.sku.descripcion,
          unidadMedida: item.sku.unidadMedida,
          centroCosto: item.centroCosto,
          campo: item.campo,
        }))}
        skus={skus.map((s) => ({ id: s.id, codigo: s.codigo, descripcion: s.descripcion, unidadMedida: s.unidadMedida, categoria: s.categoria }))}
        centrosCosto={centrosCosto}
        camposCostos={camposCostos}
        condicionesPago={condicionesPago}
        solicitudesPendientes={solicitudesPendientes}
        valoresIniciales={{
          proveedorId: orden.proveedorId,
          fecha: fechaInputValue(orden.fecha),
          hora: orden.hora ?? "",
          fechaEntrega: orden.fechaEntrega ? fechaInputValue(orden.fechaEntrega) : fechaInputValue(new Date()),
          condicionPago: orden.condicionPago ?? "",
          lugarEntrega: orden.lugarEntrega ?? "",
          observaciones: orden.observaciones ?? "",
          moneda: orden.moneda as "PEN" | "USD",
          filas: Object.fromEntries(
            orden.items.map((item) => [
              item.id,
              {
                cantidad: String(Number(item.cantidad)),
                precioUnitario: String(Number(item.precioUnitario)),
                gravado: item.gravado,
                descripcion: item.descripcion ?? "",
                centroCosto: item.centroCosto,
                campo: item.campo ?? "",
                unidadMedida: item.unidadMedida ?? item.sku.unidadMedida,
              },
            ])
          ),
        }}
        entregasIniciales={Object.fromEntries(
          orden.items.map((item) => [
            item.id,
            item.entregas.map((e) => ({
              cantidad: String(Number(e.cantidad)),
              fechaTentativa: fechaInputValue(e.fechaTentativa),
            })),
          ])
        )}
      />
    </div>
  );
}
