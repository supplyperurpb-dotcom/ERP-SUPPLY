import Link from "next/link";
import { ArrowLeftRight, Download } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { prisma } from "@/lib/db/prisma";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDateTime, formatCantidad, serializar } from "@/lib/utils";
import { agruparStockUsuarios, calcularReporteStock } from "@/lib/stock-almacen";
import { StockUsuariosTable } from "@/components/shared/stock-usuarios-table";
import { ReporteStockTable } from "./reporte-stock-table";
import type { TipoMovimientoStock } from "@prisma/client";

// A diferencia del resto de páginas del dashboard, esta no llama a
// getUsuarioActual() (no necesita el usuario), así que Next no la detecta
// como dinámica y trata de pre-renderizarla en el build — con el volumen
// real de movimientos de stock esa consulta ya tarda más de 60s y hace
// fallar el build entero. Forzado explícito: es un reporte en vivo, no
// tiene sentido cachearlo como página estática de todos modos.
export const dynamic = "force-dynamic";

const TIPO_LABEL: Record<TipoMovimientoStock, string> = {
  INGRESO: "Ingreso",
  SALIDA: "Salida",
  TRANSFERENCIA: "Transferencia",
};

const TIPO_VARIANT: Record<TipoMovimientoStock, "success" | "destructive" | "secondary"> = {
  INGRESO: "success",
  SALIDA: "destructive",
  TRANSFERENCIA: "secondary",
};

export default async function InventarioPage() {
  const [filasStock, movimientos, familias] = await Promise.all([
    calcularReporteStock(),
    prisma.movimientoStock.findMany({
      include: { sku: true, almacenOrigen: true, almacenDestino: true },
      orderBy: { fecha: "desc" },
      take: 50,
    }),
    prisma.familia.findMany({ where: { activo: true } }),
  ]);
  // Reusa filasStock (ya calculado arriba para la pestaña "Stock") en vez
  // de volver a correr calcularReporteStock: esa consulta es cara (un
  // query por sku+almacén con lote) y pedirla 2 veces en la misma carga
  // de página era lo que hacía que /logistica/inventario dejara de cargar.
  const filasStockUsuarios = agruparStockUsuarios(filasStock, familias);

  return (
    <div>
      <PageHeader
        titulo="Inventario"
        descripcion="Stock actual valorizado de insumos y materiales, y el historial de movimientos entre almacenes."
      />

      <Tabs defaultValue="stock">
        <TabsList>
          <TabsTrigger value="stock">Stock</TabsTrigger>
          <TabsTrigger value="movimientos">Movimientos</TabsTrigger>
          <TabsTrigger value="stock-usuarios">Stock Usuarios</TabsTrigger>
        </TabsList>

        <TabsContent value="stock" className="space-y-3">
          {filasStock.length === 0 ? (
            <EmptyState
              icono={ArrowLeftRight}
              titulo="Aún no hay stock registrado"
              descripcion="El stock se calcula automáticamente a partir de los ingresos, traslados y consumos de almacén."
            />
          ) : (
            <>
              <div className="flex justify-end">
                <Button variant="outline" asChild>
                  <Link href="/api/excel/inventario">
                    <Download className="mr-2 h-4 w-4" />
                    Exportar a Excel
                  </Link>
                </Button>
              </div>
              <ReporteStockTable filas={serializar(filasStock)} />
            </>
          )}
        </TabsContent>

        <TabsContent value="movimientos">
          {movimientos.length === 0 ? (
            <EmptyState
              icono={ArrowLeftRight}
              titulo="Aún no hay movimientos de inventario"
              descripcion="Los movimientos de stock se registrarán automáticamente a partir de órdenes de compra, ingresos de fruta y transferencias entre almacenes."
            />
          ) : (
            <Table>
              <TableHeader className="bg-muted/40">
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>SKU</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Cantidad</TableHead>
                  <TableHead>Almacén origen</TableHead>
                  <TableHead>Almacén destino</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {movimientos.map((movimiento) => (
                  <TableRow key={movimiento.id}>
                    <TableCell>{formatDateTime(movimiento.fecha)}</TableCell>
                    <TableCell className="font-medium">
                      {movimiento.sku.codigo} - {movimiento.sku.descripcion}
                    </TableCell>
                    <TableCell>
                      <Badge variant={TIPO_VARIANT[movimiento.tipo]}>{TIPO_LABEL[movimiento.tipo]}</Badge>
                    </TableCell>
                    <TableCell>
                      {formatCantidad(movimiento.cantidad.toString())} {movimiento.unidadMedida}
                    </TableCell>
                    <TableCell>{movimiento.almacenOrigen?.nombre ?? "—"}</TableCell>
                    <TableCell>{movimiento.almacenDestino?.nombre ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </TabsContent>

        <TabsContent value="stock-usuarios">
          <StockUsuariosTable filas={serializar(filasStockUsuarios)} urlPublicaPath="/stock-usuarios" />
        </TabsContent>
      </Tabs>
    </div>
  );
}
