import Link from "next/link";
import { Package } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PaginationControls, REGISTROS_POR_PAGINA, calcularPagina } from "@/components/shared/pagination-controls";
import { FiltroRangoFecha } from "@/components/shared/filtro-rango-fecha";
import { prisma } from "@/lib/db/prisma";
import { cn, fechaHoyPeru, formatKg, formatCantidad, rangoFechaCosecha } from "@/lib/utils";
import { CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET } from "@/lib/constants/pallet";
import { TIPOS_PRODUCTO_INDUSTRIAL } from "@/lib/constants/industrial";
import type { EstadoPallet, OrigenPalletIndustrial, Prisma } from "@prisma/client";
import { CerrarPalletBoton } from "@/components/shared/cerrar-pallet-boton";
import { cerrarPalletIndustrialAction } from "@/lib/actions/pallet-actions";
import { TarjaIndustrialBoton } from "./tarja-industrial-boton";

const ORIGEN_LABEL: Record<OrigenPalletIndustrial, string> = {
  DESCARTE_CAMPO: "Descarte Campo",
  DESCARTE_PLANTA: "Descarte Planta",
  SEPARACION: "Separación",
};

const ESTADO_LABEL: Record<EstadoPallet, string> = {
  ABIERTO: "Abierto",
  CERRADO: "Cerrado",
  SEPARADO: "Separada",
};

const ESTADO_VARIANT: Record<EstadoPallet, "success" | "secondary" | "destructive"> = {
  ABIERTO: "secondary",
  CERRADO: "success",
  SEPARADO: "destructive",
};

// "Descarte Campo" no tiene este concepto (siempre es ese tipo fijo); para
// Descarte Planta/Separación se deriva de la primera línea, igual que en
// la ruta del PDF (nunca se mezcla dentro de un mismo pallet).
const TIPOS_PRODUCTO_FILTRO = ["Descarte Campo", ...TIPOS_PRODUCTO_INDUSTRIAL] as const;

export default async function TarjasIndustrialPage({
  searchParams,
}: {
  searchParams: Promise<{
    pallet?: string;
    variedad?: string;
    desde?: string;
    hasta?: string;
    tipoProducto?: string;
    ingresoFrutaId?: string;
    ingresoIndustrialId?: string;
    pagina?: string;
  }>;
}) {
  const {
    pallet,
    variedad,
    desde,
    hasta,
    tipoProducto: tipoProductoParam,
    ingresoFrutaId,
    ingresoIndustrialId,
    pagina: paginaParam,
  } = await searchParams;
  const tipoProducto = TIPOS_PRODUCTO_FILTRO.includes(tipoProductoParam as (typeof TIPOS_PRODUCTO_FILTRO)[number])
    ? (tipoProductoParam as (typeof TIPOS_PRODUCTO_FILTRO)[number])
    : null;
  const pagina = calcularPagina(paginaParam);
  // Por defecto (primera visita, sin tocar el filtro) se muestra solo lo de
  // hoy — mismo criterio que el resto de los filtros de fecha del sistema.
  // `desde`/`hasta` ausentes del todo son distintos de "" (el usuario vació
  // el campo a propósito): solo el primer caso cae a hoy.
  const desdeEfectivo = desde === undefined ? fechaHoyPeru() : desde;
  const hastaEfectivo = hasta === undefined ? fechaHoyPeru() : hasta;
  const fechaCosecha = rangoFechaCosecha(desdeEfectivo, hastaEfectivo);

  // Si viene de "Ir a Tarjas Industrial" desde el detalle de un ingreso, se busca
  // su número para el aviso de filtro activo (y por si el id ya no existe).
  const [ingresoFrutaFiltrado, ingresoIndustrialFiltrado] = await Promise.all([
    ingresoFrutaId ? prisma.ingresoFruta.findUnique({ where: { id: ingresoFrutaId }, select: { numero: true } }) : null,
    ingresoIndustrialId ? prisma.ingresoIndustrial.findUnique({ where: { id: ingresoIndustrialId }, select: { numero: true } }) : null,
  ]);

  const where: Prisma.PalletIndustrialWhereInput = ingresoFrutaFiltrado
    ? { lineasFruta: { some: { ingresoFrutaId } } }
    : ingresoIndustrialFiltrado
      ? { lineas: { some: { ingresoIndustrialId } } }
      : {
          AND: [
            pallet ? { numero: { contains: pallet, mode: "insensitive" } } : {},
            variedad || fechaCosecha
              ? {
                  OR: [
                    {
                      lineas: {
                        some: {
                          ...(variedad ? { variedad: { contains: variedad, mode: "insensitive" } } : {}),
                          ...(fechaCosecha ? { fechaCosecha } : {}),
                        },
                      },
                    },
                    {
                      lineasFruta: {
                        some: {
                          ...(variedad ? { variedad: { contains: variedad, mode: "insensitive" } } : {}),
                          ...(fechaCosecha ? { ingresoFruta: { fechaCosecha } } : {}),
                        },
                      },
                    },
                    {
                      lineasSeparacion: {
                        some: {
                          ...(variedad ? { variedad: { contains: variedad, mode: "insensitive" } } : {}),
                          ...(fechaCosecha ? { fechaCosecha } : {}),
                        },
                      },
                    },
                  ],
                }
              : {},
            // "Descarte Campo" se reconoce por el origen (siempre fijo); los
            // otros dos tipos viven como texto en las líneas (nunca se
            // mezclan dentro de un mismo pallet, ver validarUniformidadEnGrupo).
            tipoProducto
              ? tipoProducto === "Descarte Campo"
                ? { origen: "DESCARTE_CAMPO" }
                : {
                    OR: [
                      { lineas: { some: { tipoProducto } } },
                      { lineasSeparacion: { some: { tipoProducto } } },
                    ],
                  }
              : {},
          ],
        };

  // Un pallet Industrial viene de Ingreso Industrial Planta (líneas en `lineas`, Descarte Planta)
  // o de líneas "Descarte Campo" de Ingreso de Materia Prima (`lineasFruta`)
  // — nunca de ambos a la vez (ver PalletIndustrial.origen).
  const [total, pallets] = await Promise.all([
    prisma.palletIndustrial.count({ where }),
    prisma.palletIndustrial.findMany({
      where,
      include: {
        tarja: { include: { despacho: true } },
        lineas: { select: { variedad: true, tipoProducto: true } },
        lineasFruta: {
          select: { variedad: true, proveedor: { select: { razonSocial: true } } },
        },
        lineasSeparacion: { select: { variedad: true, tipoProducto: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (pagina - 1) * REGISTROS_POR_PAGINA,
      take: REGISTROS_POR_PAGINA,
    }),
  ]);
  const totalPaginas = Math.max(1, Math.ceil(total / REGISTROS_POR_PAGINA));

  return (
    <div>
      <PageHeader
        titulo="Tarjas Industrial"
        descripcion="Etiqueta impresa (10 × 15 cm) de un pallet de descarte armado desde Ingreso Industrial Planta (Descarte Planta) o desde líneas Descarte Campo de Ingreso de Materia Prima: variedad, cantidad de bandejas y peso neto. Independiente de las Tarjas de fruta exportable."
      />

      {(ingresoFrutaFiltrado || ingresoIndustrialFiltrado) && (
        <div className="mb-4 flex items-center justify-between rounded-lg border bg-muted/50 px-4 py-2 text-sm">
          <span>
            Mostrando solo las tarjas del ingreso{" "}
            <strong>{ingresoFrutaFiltrado?.numero ?? ingresoIndustrialFiltrado?.numero}</strong>.
          </span>
          <Link href="/acopio/tarjas-industrial" className="text-primary hover:underline">
            Ver todas las tarjas Industrial
          </Link>
        </div>
      )}

      <form className="mb-4 flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4">
        <div className="grid gap-1.5">
          <Label htmlFor="pallet">N.º de pallet / tarja</Label>
          <Input id="pallet" name="pallet" placeholder="Ej. PINDUSTRIAL-0001" defaultValue={pallet ?? ""} className="w-[170px]" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="variedad">Variedad</Label>
          <Input id="variedad" name="variedad" placeholder="Ej. ARANA" defaultValue={variedad ?? ""} className="w-[170px]" />
        </div>
        <FiltroRangoFecha desde={desdeEfectivo} hasta={hastaEfectivo} label="Fecha de cosecha" />
        <div className="grid gap-1.5">
          <Label htmlFor="tipoProducto">Tipo de producto</Label>
          <select
            id="tipoProducto"
            name="tipoProducto"
            defaultValue={tipoProducto ?? ""}
            className={cn(
              "flex h-10 w-[180px] rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            )}
          >
            <option value="">Todos</option>
            {TIPOS_PRODUCTO_FILTRO.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" variant="secondary">
          Filtrar
        </Button>
        {(pallet || variedad || desde || hasta || tipoProducto || ingresoFrutaFiltrado || ingresoIndustrialFiltrado) && (
          <Button type="button" variant="ghost" asChild>
            <Link href="/acopio/tarjas-industrial">Limpiar filtro</Link>
          </Button>
        )}
      </form>

      {pallets.length === 0 ? (
        <EmptyState
          icono={Package}
          titulo={
            pallet || variedad || desde || hasta || tipoProducto || ingresoFrutaFiltrado || ingresoIndustrialFiltrado
              ? "No hay pallets Industrial que coincidan con el filtro"
              : "Aún no hay pallets Industrial armados"
          }
          descripcion={
            pallet || variedad || desde || hasta || tipoProducto || ingresoFrutaFiltrado || ingresoIndustrialFiltrado
              ? "Prueba con otro criterio de búsqueda o limpia el filtro."
              : "Los pallets Industrial se crean al registrar un ingreso en Ingreso Industrial Planta o una línea Descarte Campo en Ingreso de Materia Prima."
          }
        />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Pallet</TableHead>
                <TableHead>Origen</TableHead>
                <TableHead>Fundo</TableHead>
                <TableHead>Variedades</TableHead>
                <TableHead>Tipo de producto</TableHead>
                <TableHead>Bandejas</TableHead>
                <TableHead>Peso neto</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Despacho</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pallets.map((pallet) => {
                // El descarte de planta (pallet.lineas / IngresoIndustrial) ya no tiene
                // fundo — solo el descarte de campo (lineasFruta / IngresoFruta)
                // puede aportar uno acá.
                const proveedores = Array.from(
                  new Set(pallet.lineasFruta.map((l) => l.proveedor.razonSocial))
                ).join(", ");
                const detalle = Array.from(
                  new Set([
                    ...pallet.lineas.map((l) => l.variedad),
                    ...pallet.lineasFruta.map((l) => l.variedad),
                    ...pallet.lineasSeparacion.map((l) => l.variedad),
                  ])
                ).join(", ");
                const tipoProductoMostrado =
                  pallet.origen === "DESCARTE_CAMPO"
                    ? "Descarte Campo"
                    : (pallet.lineas[0]?.tipoProducto ?? pallet.lineasSeparacion[0]?.tipoProducto ?? "—");
                return (
                  <TableRow key={pallet.id}>
                    <TableCell className="font-medium">
                      <Link href={`/acopio/tarjas-industrial/${pallet.id}`} className="text-primary hover:underline">
                        {pallet.numero}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{ORIGEN_LABEL[pallet.origen]}</Badge>
                    </TableCell>
                    <TableCell>{proveedores || "—"}</TableCell>
                    <TableCell className="max-w-[220px] truncate" title={detalle}>
                      {detalle || "—"}
                    </TableCell>
                    <TableCell>{tipoProductoMostrado}</TableCell>
                    <TableCell>
                      {formatCantidad(pallet.cantidadBandejas)} / {CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET}
                    </TableCell>
                    <TableCell>{formatKg(Number(pallet.pesoNetoKg))}</TableCell>
                    <TableCell>
                      <Badge variant={ESTADO_VARIANT[pallet.estado]}>{ESTADO_LABEL[pallet.estado]}</Badge>
                    </TableCell>
                    <TableCell>
                      {pallet.tarja?.despacho ? (
                        <Badge variant="success">{pallet.tarja.despacho.numero}</Badge>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <CerrarPalletBoton palletId={pallet.id} estado={pallet.estado} accion={cerrarPalletIndustrialAction} />
                        <TarjaIndustrialBoton palletId={pallet.id} tarjaNumero={pallet.tarja?.numero ?? null} />
                        {pallet.estado !== "SEPARADO" && (
                          <Button variant="outline" size="sm" asChild>
                            <Link href={`/acopio/tarjas-industrial/${pallet.id}/separar`}>Separar tarja</Link>
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          <PaginationControls
            paginaActual={pagina}
            totalPaginas={totalPaginas}
            total={total}
            searchParams={{
              pallet,
              variedad,
              desde: desdeEfectivo,
              hasta: hastaEfectivo,
              tipoProducto: tipoProducto ?? undefined,
              ingresoFrutaId,
              ingresoIndustrialId,
            }}
          />
        </>
      )}
    </div>
  );
}
