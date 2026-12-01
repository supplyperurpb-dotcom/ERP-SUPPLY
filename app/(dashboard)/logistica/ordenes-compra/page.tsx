import { ShoppingCart } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { prisma } from "@/lib/db/prisma";
import { codigoAprobador, formatDate, formatMoneda } from "@/lib/utils";
import { CATEGORIAS_COMPRA } from "@/lib/constants/compras";
import { getUsuarioActual } from "@/lib/auth/session";
import {
  esComprador,
  estadoOrdenParaUsuario,
  firmaBloqueadaPorOrdenSecuencial,
  obtenerAprobadoresEspeciales,
  puedeAnularOrden,
  resolverAprobadorEfectivo,
} from "@/lib/compras";
import { OrdenesCompraTable, type FilaOrdenCompra } from "./ordenes-compra-table";
import { NuevaOrdenDialog } from "./nueva-orden-dialog";
import type { AreaEmpresa } from "@prisma/client";

export default async function OrdenesCompraPage() {
  const usuario = await getUsuarioActual();

  // Los Compradores gestionan las compras de toda la empresa, así que ven
  // todas, no solo las de su área.
  const esCompradorUsuario = usuario ? esComprador(usuario) : false;
  // Igual que en Solicitudes de pedido: todo usuario con área asignada
  // (sea o no aprobador) solo ve las OC/OS que tengan al menos una línea
  // de su propia área; ADMIN y Compradores ven todas.
  const areaUsuario = usuario && !esCompradorUsuario ? usuario.area : null;

  // Casillas de aprobación masiva (pedido explícito, 2026-11-25: para el
  // usuario del Gerente de Supply Chain, u otro aprobador especial, no solo
  // ADMIN) — mismo criterio que el botón "Aprobar" del detalle
  // (firmaPropiaId en [id]/page.tsx), pero sin el respaldo de ADMIN: acá es
  // solo para quien tiene su propio rol de aprobación pendiente.
  const aprobadoresEspeciales = await obtenerAprobadoresEspeciales();

  // Roles especiales que ESTE usuario resuelve hoy (el titular, o quien lo
  // reemplaza por vacaciones, ver resolverAprobadorEfectivo) — si no es
  // Comprador/ADMIN y resuelve al menos uno, es un "aprobador especial
  // puro" (Carlos Gozzer/Juan Rioja/Jorge Quijano/Pablo Díaz) y su
  // visibilidad de OC/OS se restringe más abajo (pedido explícito,
  // 2026-12-02): ya no ve TODAS las órdenes por tener el rol
  // APROBADOR_GENERAL, solo las que debe aprobar él, y solo cuando le toca
  // el turno (ver firmaBloqueadaPorOrdenSecuencial) — ni para consulta ve
  // las demás.
  const ROLES_ESPECIALES = ["GERENTE_RRHH", "GERENTE_SUPPLY", "DISTRICT_CONTROLLER", "GERENTE_GENERAL"] as const;
  const misRolesEspeciales =
    usuario && !esCompradorUsuario
      ? ROLES_ESPECIALES.filter((rol) => resolverAprobadorEfectivo(rol, aprobadoresEspeciales)?.usuarioId === usuario.id)
      : [];
  const esAprobadorEspecialPuro = misRolesEspeciales.length > 0;

  // Un borrador que todavía no se envió a aprobación (sin ninguna firma,
  // ver enviarAprobacionOrdenCompraAction) no debe aparecer para nadie que
  // no sea Comprador — ni siquiera un aprobador especial. Una orden que
  // volvió a BORRADOR por deshacerse una firma ya tiene sus firmas y sigue
  // siendo visible, como antes.
  const ordenesCandidatas = await prisma.ordenCompra.findMany({
    where: {
      AND: [
        areaUsuario && !esAprobadorEspecialPuro ? { items: { some: { centroCosto: areaUsuario as AreaEmpresa } } } : {},
        esCompradorUsuario ? {} : { NOT: { estado: "BORRADOR", firmas: { none: {} } } },
      ],
    },
    include: { proveedor: true, firmas: true },
    orderBy: { createdAt: "desc" },
  });

  // Un aprobador especial puro solo ve la orden si alguno de sus roles es
  // de los que esa orden requiere Y ya le toca el turno (los roles
  // anteriores en la cadena ya aprobaron la suya) — nunca las demás,
  // "ni para consulta".
  const ordenes = esAprobadorEspecialPuro
    ? ordenesCandidatas.filter((orden) =>
        misRolesEspeciales.some(
          (rol) => orden.firmas.some((f) => f.rol === rol) && !firmaBloqueadaPorOrdenSecuencial(orden.firmas, rol)
        )
      )
    : ordenesCandidatas;

  // Anular una OC/OS es para Compradores y el Gerente de Supply Chain
  // (pedido explícito, 2026-11-27); solo si no está ya aprobada (ver el
  // mismo criterio en anularOrdenCompraAction) — si lo está, primero hay
  // que deshacer su(s) firma(s) de aprobación.
  const esGerenteSupply = usuario ? resolverAprobadorEfectivo("GERENTE_SUPPLY", aprobadoresEspeciales)?.usuarioId === usuario.id : false;
  // Juan Rioja no debe tener la opción de anular aunque sea Comprador
  // (pedido explícito, 2026-12-01) — ver puedeAnularOrden.
  const puedeAnularGlobal = (usuario ? puedeAnularOrden(usuario) : false) || esGerenteSupply;

  // Filtro "Comprador" (pedido explícito, 2026-12-02): quién generó la OC/OS
  // — mismo código de 2 letras + apellido que en Consumo de almacén
  // (codigoAprobador), no hay relación directa a Usuario en el modelo así
  // que se resuelve aparte, en un solo query por los ids distintos.
  const idsCreadores = [...new Set(ordenes.map((o) => o.creadoPorId).filter((id): id is string => !!id))];
  const creadores = idsCreadores.length > 0 ? await prisma.usuario.findMany({ where: { id: { in: idsCreadores } } }) : [];
  const creadorPorId = new Map(creadores.map((u) => [u.id, codigoAprobador(u.nombres, u.apellidos)]));

  const filas: FilaOrdenCompra[] = ordenes.map((orden) => {
    const puedeAnular = puedeAnularGlobal && orden.estado !== "RECHAZADO" && orden.estado !== "ANULADO" && orden.estado !== "APROBADO";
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
            esCompradorUsuario && (
              <div className="flex items-center gap-2">
                <NuevaOrdenDialog etiqueta="Con Solped" basePath="/logistica/ordenes-compra/nuevo" variant="default" />
                <NuevaOrdenDialog etiqueta="Directa" basePath="/logistica/ordenes-compra/nueva-directa" />
              </div>
            )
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
