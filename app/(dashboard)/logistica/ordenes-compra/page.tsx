import { Download, ShoppingCart } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { prisma } from "@/lib/db/prisma";
import { codigoAprobador, formatDate, formatMoneda } from "@/lib/utils";
import { CATEGORIAS_COMPRA } from "@/lib/constants/compras";
import { getUsuarioActual } from "@/lib/auth/session";
import {
  estadoOrdenParaUsuario,
  firmaBloqueadaPorOrdenSecuencial,
  obtenerOrdenesCompraVisibles,
  ordenEditableOAnulable,
  puedeAnularOrden,
  puedeCrearOrdenAbierta,
  puedeCrearOrdenDirecta,
  resolverAprobadorEfectivo,
} from "@/lib/compras";
import { OrdenesCompraTable, type FilaOrdenCompra } from "./ordenes-compra-table";
import { NuevaOrdenDialog } from "./nueva-orden-dialog";

export default async function OrdenesCompraPage() {
  const usuario = await getUsuarioActual();

  // Mismo límite de visibilidad que el export a Excel (ver
  // obtenerOrdenesCompraVisibles en lib/compras.ts): Compradores/ADMIN ven
  // todas; un usuario con área asignada solo las de su área; un aprobador
  // especial "puro" solo las que le toca firmar a él.
  const { ordenes, esCompradorUsuario, esAprobadorEspecialPuro, aprobadoresEspeciales } =
    await obtenerOrdenesCompraVisibles(usuario);

  // Anular una OC/OS es solo para Compradores (ya no hay excepción para
  // el Gerente de Supply Chain — pedido explícito, 2026-12-02); Juan
  // Rioja tampoco la tiene aunque sea Comprador (ver puedeAnularOrden).
  // Solo si no está ya aprobada (si lo está, primero hay que deshacer
  // su(s) firma(s), ver mismo criterio en anularOrdenCompraAction), y
  // solo quien generó la orden puede anularla — ni siquiera otro
  // Comprador puede anular la orden de un compañero.
  const puedeAnularGlobal = usuario ? puedeAnularOrden(usuario) : false;

  // Filtro "Comprador" (pedido explícito, 2026-12-02): quién generó la OC/OS
  // — mismo código de 2 letras + apellido que en Consumo de almacén
  // (codigoAprobador), no hay relación directa a Usuario en el modelo así
  // que se resuelve aparte, en un solo query por los ids distintos.
  const idsCreadores = [...new Set(ordenes.map((o) => o.creadoPorId).filter((id): id is string => !!id))];
  const creadores = idsCreadores.length > 0 ? await prisma.usuario.findMany({ where: { id: { in: idsCreadores } } }) : [];
  const creadorPorId = new Map(creadores.map((u) => [u.id, codigoAprobador(u.nombres, u.apellidos)]));
  const creadorNombrePorId = new Map(creadores.map((u) => [u.id, `${u.nombres} ${u.apellidos}`]));

  const filas: FilaOrdenCompra[] = ordenes.map((orden) => {
    const puedeAnular = puedeAnularGlobal && orden.creadoPorId === usuario?.id && ordenEditableOAnulable(orden);
    const firmaPendientePropia =
      usuario && (orden.estado === "BORRADOR" || orden.estado === "PENDIENTE")
        ? orden.firmas.find(
            (f) =>
              f.estado === "PENDIENTE" &&
              !firmaBloqueadaPorOrdenSecuencial(orden.firmas, f.rol) &&
              resolverAprobadorEfectivo(f.rol, aprobadoresEspeciales)?.usuarioId === usuario.id
          )
        : undefined;
    return {
      id: orden.id,
      numero: orden.numero,
      categoria: orden.categoria as "COMPRA" | "SERVICIO",
      categoriaLabel: CATEGORIAS_COMPRA.find((c) => c.valor === orden.categoria)?.nombre ?? orden.categoria,
      proveedorRazonSocial: orden.proveedor.razonSocial,
      estado: estadoOrdenParaUsuario(orden, usuario?.id, aprobadoresEspeciales),
      fecha: formatDate(orden.fecha),
      subtotal: formatMoneda(orden.subtotal.toString(), orden.moneda),
      igv: formatMoneda(orden.igv.toString(), orden.moneda),
      montoTotal: formatMoneda(orden.montoTotal.toString(), orden.moneda),
      compradorCodigo: orden.creadoPorId ? (creadorPorId.get(orden.creadoPorId) ?? null) : null,
      generadoPorNombre: orden.creadoPorId ? (creadorNombrePorId.get(orden.creadoPorId) ?? "—") : "—",
      puedeAnular,
      puedeFirmar: !!firmaPendientePropia,
    };
  });

  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0">
        <PageHeader
          titulo="Órdenes de compra"
          descripcion="Órdenes de compra emitidas a proveedores de insumos, generadas a partir de solicitudes de pedido."
          acciones={
            <div className="flex items-center gap-2">
              <Button variant="outline" asChild>
                <Link href="/api/excel/ordenes-compra">
                  <Download className="mr-2 h-4 w-4" />
                  Exportar a Excel
                </Link>
              </Button>
              {esCompradorUsuario && (
                <>
                  <NuevaOrdenDialog
                    etiqueta="Con Solped"
                    basePath="/logistica/ordenes-compra/nuevo"
                    variant="default"
                    permiteAbierta={!!usuario && puedeCrearOrdenAbierta(usuario)}
                  />
                  {usuario && puedeCrearOrdenDirecta(usuario) && (
                    <NuevaOrdenDialog etiqueta="Directa" basePath="/logistica/ordenes-compra/nueva-directa" />
                  )}
                </>
              )}
            </div>
          }
        />
      </div>

      {ordenes.length === 0 ? (
        <EmptyState
          icono={ShoppingCart}
          titulo={esAprobadorEspecialPuro ? "No tienes órdenes pendientes de tu firma" : "Aún no hay órdenes de compra ni de servicio"}
          descripcion={
            esAprobadorEspecialPuro
              ? "Las órdenes que te toque aprobar aparecerán acá apenas sea tu turno."
              : "Genera la primera con los botones de arriba, jalando ítems pendientes de una o varias solicitudes de la misma categoría."
          }
        />
      ) : (
        <OrdenesCompraTable filas={filas} />
      )}
    </div>
  );
}
