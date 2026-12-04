import Image from "next/image";
import { calcularStockUsuarios } from "@/lib/stock-almacen";
import { StockUsuariosTable } from "@/components/shared/stock-usuarios-table";
import { serializar } from "@/lib/utils";

// Vista pública de solo lectura (pedido explícito, 2026-12-04): no vive
// bajo (dashboard) a propósito, para que no requiera sesión ni muestre el
// sidebar — ver también RUTAS_PUBLICAS en middleware.ts, que la deja
// pasar sin usuario. No hay getUsuarioActual() acá (no la necesita), así
// que Next no la detecta como dinámica y trata de pre-renderizarla en el
// build — mismo fix que /logistica/inventario.
export const dynamic = "force-dynamic";

export default async function StockUsuariosPage() {
  const filas = await calcularStockUsuarios();

  return (
    <div className="min-h-screen bg-muted/40 p-4 sm:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex items-center gap-3">
          <div className="relative h-10 w-10 shrink-0">
            <Image src="/logo-rpb.jpg" alt="Logo de ZAVIA" fill sizes="40px" className="object-contain" />
          </div>
          <div>
            <h1 className="text-lg font-semibold">Stock Usuarios</h1>
            <p className="text-sm text-muted-foreground">ZAVIA · Consulta pública de stock por familia, lote y vencimiento.</p>
          </div>
        </div>

        <div className="rounded-lg border bg-background p-4">
          <StockUsuariosTable filas={serializar(filas)} />
        </div>
      </div>
    </div>
  );
}
