import { prisma } from "@/lib/db/prisma";
import { NOMBRE_ORDEN } from "@/lib/constants/compras";
import { obtenerAprobadoresArea, obtenerAprobadoresEspeciales, puedeAprobarSolicitud, resolverAprobadorEfectivo } from "@/lib/compras";
import type { UsuarioActual } from "@/lib/auth/session";

export type NotificacionPendiente = {
  id: string;
  titulo: string;
  descripcion: string;
  href: string;
};

// Campana de notificaciones (Topbar): junta 3 alertas pedidas explícitamente —
// 1) OC/OS con firma pendiente del rol especial del usuario actual (mismo
//    criterio de "quién puede firmar ahora" que ordenes-compra/[id]/page.tsx,
//    ver firmaQuePuedeUsar: el ADMIN siempre cuenta como respaldo);
// 2) Registros de avance (Gestión de Servicios) pendientes de VB — llega a
//    quien el comprador le pidió el VB al enviar la solicitud, y además
//    siempre al ADMIN (pedido explícito: "debe quedar asignado a quien se
//    le solicita... al admin siempre le debe llegar todo", mismo criterio
//    de respaldo que el resto de flujos de aprobación de este ERP); y
// 3) Solicitudes de pedido PENDIENTE (toda Solped nace así, no hay un
//    "enviar a aprobación" aparte) — llega a quien realmente la puede
//    aprobar AHORA (pedido explícito, 2026-12-16: antes nadie recibía
//    notificación de esto), reusando el mismo puedeAprobarSolicitud ya
//    usado para permitir/bloquear el botón Aprobar/Rechazar: el aprobador
//    configurado para esa área puntual, más ADMIN y los APROBADOR_GENERAL
//    (salvo el acotamiento a su propia área de Carlos Gozzer).
export async function obtenerNotificacionesPendientes(usuario: UsuarioActual): Promise<NotificacionPendiente[]> {
  const esAdmin = usuario.roles.includes("ADMIN");

  const [aprobadoresEspeciales, firmasPendientes, registrosPendientesVb, aprobadoresArea, solpedsPendientes] = await Promise.all([
    obtenerAprobadoresEspeciales(),
    prisma.ordenCompraFirma.findMany({
      where: {
        estado: "PENDIENTE",
        ordenCompra: { estado: { in: ["BORRADOR", "PENDIENTE"] } },
      },
      include: { ordenCompra: { include: { proveedor: true } } },
    }),
    prisma.registroAvance.findMany({
      where: { estado: "PENDIENTE_VB", ...(esAdmin ? {} : { aprobadorId: usuario.id }) },
      include: { servicioGestionado: { include: { ordenCompra: { include: { proveedor: true } } } } },
    }),
    obtenerAprobadoresArea(),
    prisma.solicitudPedido.findMany({
      where: { estado: "PENDIENTE" },
      select: { id: true, numero: true, area: true, solicitanteId: true },
    }),
  ]);

  const notificacionesFirmas: NotificacionPendiente[] = firmasPendientes
    .filter((firma) => resolverAprobadorEfectivo(firma.rol, aprobadoresEspeciales)?.usuarioId === usuario.id || esAdmin)
    .map((firma) => ({
      id: `firma-${firma.id}`,
      titulo: `${NOMBRE_ORDEN[firma.ordenCompra.categoria]} ${firma.ordenCompra.numero} pendiente de aprobar`,
      descripcion: firma.ordenCompra.proveedor.razonSocial,
      href: `/logistica/ordenes-compra/${firma.ordenCompraId}`,
    }));

  const notificacionesVb: NotificacionPendiente[] = registrosPendientesVb.map((registro) => ({
    id: `vb-${registro.id}`,
    titulo: `Avance OS ${registro.servicioGestionado.ordenCompra.numero} pendiente de VB`,
    descripcion: `Registro de Avance ${registro.numero} · ${registro.servicioGestionado.ordenCompra.proveedor.razonSocial}`,
    href: `/logistica/gestion-servicios/${registro.servicioGestionado.ordenCompraId}/registro/${registro.numero}`,
  }));

  const aprobadoresPorArea = new Map(aprobadoresArea.map((a) => [a.area, a.usuarioId]));
  const idsSolicitantes = [...new Set(solpedsPendientes.map((s) => s.solicitanteId).filter((id): id is string => !!id))];
  const solicitantes = idsSolicitantes.length
    ? await prisma.usuario.findMany({ where: { id: { in: idsSolicitantes } } })
    : [];
  const solicitantePorId = new Map(solicitantes.map((u) => [u.id, u]));

  const notificacionesSolpeds: NotificacionPendiente[] = solpedsPendientes
    .filter((s) =>
      puedeAprobarSolicitud({ usuarioId: usuario.id, email: usuario.email, roles: usuario.roles, area: s.area, aprobadoresPorArea })
    )
    .map((s) => {
      const solicitante = s.solicitanteId ? solicitantePorId.get(s.solicitanteId) : null;
      return {
        id: `solped-${s.id}`,
        titulo: `Solicitud ${s.numero} pendiente de aprobar`,
        descripcion: solicitante ? `${solicitante.nombres} ${solicitante.apellidos}` : "—",
        href: `/logistica/solicitudes-pedido/${s.id}`,
      };
    });

  return [...notificacionesFirmas, ...notificacionesVb, ...notificacionesSolpeds];
}
