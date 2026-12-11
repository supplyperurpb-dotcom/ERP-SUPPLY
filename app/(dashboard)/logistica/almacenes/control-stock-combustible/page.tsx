import { PageHeader } from "@/components/shared/page-header";
import { BotonAnterior } from "@/components/shared/boton-anterior";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { Gauge } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { formatDate, formatDateTime, nombreAbreviadoUsuario } from "@/lib/utils";
import { CODIGOS_COMBUSTIBLE_MEDIBLES } from "@/lib/validations/medida-combustible";
import { AgregarMedidaDialog } from "./agregar-medida-dialog";

export default async function ControlStockCombustiblePage() {
  const [almacenes, skus, medidas] = await Promise.all([
    prisma.almacen.findMany({
      where: { activo: true, categoriaGeneral: "COMBUSTIBLE" },
      orderBy: { codigo: "asc" },
    }),
    prisma.sku.findMany({
      where: { activo: true, codigo: { in: [...CODIGOS_COMBUSTIBLE_MEDIBLES] } },
      orderBy: { codigo: "asc" },
    }),
    prisma.medidaCombustible.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { almacen: true, sku: true },
    }),
  ]);

  // No hay relación directa a Usuario en el modelo (mismo criterio que
  // compradorCodigo en Órdenes de Compra) — se resuelve aparte, en un solo
  // query por los ids distintos.
  const idsCreadores = [...new Set(medidas.map((m) => m.creadoPorId).filter((id): id is string => !!id))];
  const creadores = idsCreadores.length > 0 ? await prisma.usuario.findMany({ where: { id: { in: idsCreadores } } }) : [];
  const creadorPorId = new Map(creadores.map((u) => [u.id, nombreAbreviadoUsuario(u)]));

  return (
    <div>
      <PageHeader
        titulo="Control de Stock Combustible"
        descripcion="Historial de medidas físicas (con vara/regla) del nivel de combustible, en centímetros, por almacén."
        acciones={
          <>
            <BotonAnterior />
            <AgregarMedidaDialog
              almacenes={almacenes.map((a) => ({ id: a.id, codigo: a.codigo, nombre: a.nombre }))}
              skus={skus.map((s) => ({ id: s.id, codigo: s.codigo, descripcion: s.descripcion }))}
            />
          </>
        }
      />

      {medidas.length === 0 ? (
        <EmptyState
          icono={Gauge}
          titulo="Aún no hay medidas registradas"
          descripcion="Registra la primera con el botón 'Agregar Medida' de arriba."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Código</TableHead>
                <TableHead>Almacén</TableHead>
                <TableHead>Combustible</TableHead>
                <TableHead>Fecha de registro</TableHead>
                <TableHead>Hora</TableHead>
                <TableHead>Fecha de contabilización</TableHead>
                <TableHead className="text-right">Medida (cm)</TableHead>
                <TableHead className="text-right">Stock (Gal)</TableHead>
                <TableHead>Registrado por</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {medidas.map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="font-medium">{m.numero}</TableCell>
                  <TableCell>
                    <span className="font-mono text-muted-foreground">{m.almacen.codigo}</span> {m.almacen.nombre}
                  </TableCell>
                  <TableCell>
                    <span className="font-mono text-muted-foreground">{m.sku.codigo}</span> {m.sku.descripcion}
                  </TableCell>
                  <TableCell>{formatDateTime(m.fecha)}</TableCell>
                  <TableCell>{m.hora}</TableCell>
                  <TableCell>{formatDate(m.fechaContabilizacion)}</TableCell>
                  <TableCell className="text-right">{Number(m.medidaCm).toLocaleString("es-PE")}</TableCell>
                  <TableCell className="text-right">
                    {m.stockGalones !== null
                      ? Number(m.stockGalones).toLocaleString("es-PE", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })
                      : "—"}
                  </TableCell>
                  <TableCell>{m.creadoPorId ? (creadorPorId.get(m.creadoPorId) ?? "—") : "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
