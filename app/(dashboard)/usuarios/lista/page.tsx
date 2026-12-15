import Link from "next/link";
import { redirect } from "next/navigation";
import { Plus, Users } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { prisma } from "@/lib/db/prisma";
import { getUsuarioActual } from "@/lib/auth/session";
import { obtenerAprobadoresArea } from "@/lib/compras";
import { AREAS_EMPRESA } from "@/lib/constants/compras";
import { type RolNombre } from "@/lib/auth/constants";
import { UsuariosTable } from "./usuarios-table";

export default async function UsuariosPage() {
  const usuarioActual = await getUsuarioActual();
  if (!usuarioActual || !usuarioActual.roles.includes("ADMIN")) {
    redirect("/inicio");
  }

  const [usuarios, aprobadores] = await Promise.all([
    prisma.usuario.findMany({
      include: { asignacionesRol: { include: { rol: true } } },
      orderBy: { createdAt: "desc" },
    }),
    obtenerAprobadoresArea(),
  ]);

  const areaPorUsuarioId = new Map(aprobadores.map((a) => [a.usuarioId, a.area]));

  const filas = usuarios.map((usuario) => {
    const area = areaPorUsuarioId.get(usuario.id);
    return {
      id: usuario.id,
      nombres: usuario.nombres,
      apellidos: usuario.apellidos,
      dni: usuario.dni,
      cargo: usuario.cargo,
      email: usuario.email,
      roles: usuario.asignacionesRol.map((a) => a.rol.nombre as RolNombre),
      areaNombre: area ? (AREAS_EMPRESA.find((a) => a.valor === area)?.nombre ?? area) : null,
      activo: usuario.activo,
    };
  });

  return (
    <div>
      <PageHeader
        titulo="Usuarios"
        descripcion="Cuentas con acceso al sistema y su rol: usuario aprobador (solo ve y aprueba solicitudes/órdenes de su área) o usuario regular."
        acciones={
          <Button asChild>
            <Link href="/usuarios/nuevo">
              <Plus className="mr-2 h-4 w-4" />
              Nuevo usuario
            </Link>
          </Button>
        }
      />

      {filas.length === 0 ? (
        <EmptyState icono={Users} titulo="Aún no hay usuarios" descripcion="Crea el primero con el botón de arriba." />
      ) : (
        <UsuariosTable filas={filas} />
      )}
    </div>
  );
}
