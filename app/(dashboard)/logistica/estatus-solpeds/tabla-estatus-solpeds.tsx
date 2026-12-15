"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCantidad, formatDate, formatMoneda } from "@/lib/utils";
import {
  ESTADO_APROBACION_LABEL,
  ESTADO_ATENCION_SOLPED_LABEL,
  ESTADO_COMPRA_LABEL,
  ESTADO_GENERAL_LABEL,
  ESTADO_GENERAL_VARIANT,
  type EstadoAprobacionSolped,
  type EstadoAtencionSolped,
  type EstadoCompraSolped,
  type FilaEstatusSolped,
} from "@/lib/estatus-solpeds";
import { TrazabilidadItemDialog } from "./trazabilidad-item-dialog";

const ESTADO_APROBACION_VARIANT: Record<EstadoAprobacionSolped, BadgeProps["variant"]> = {
  PENDIENTE: "secondary",
  APROBADO: "success",
  RECHAZADO: "destructive",
  ANULADO: "destructive",
};
const ESTADO_COMPRA_VARIANT: Record<EstadoCompraSolped, BadgeProps["variant"]> = {
  NO_APLICA: "outline",
  PENDIENTE_OC: "warning",
  PARCIALMENTE_COMPRADO: "info",
  COMPRADO: "success",
  CERRADO: "secondary",
};
const ESTADO_ATENCION_VARIANT: Record<EstadoAtencionSolped, BadgeProps["variant"]> = {
  NO_APLICA: "outline",
  PENDIENTE_ATENCION: "warning",
  PARCIALMENTE_ATENDIDO: "info",
  ATENDIDO: "success",
};

function usdOrGuion(valor: number | null): string {
  return valor !== null ? formatMoneda(valor, "USD") : "—";
}
function fechaOGuion(valor: Date | null): string {
  return valor ? formatDate(valor) : "—";
}

type Columna = {
  id: string;
  grupo: string;
  label: string;
  numeric?: boolean;
  render: (f: FilaEstatusSolped) => React.ReactNode;
  sortValue?: (f: FilaEstatusSolped) => string | number;
};

const COLUMNAS: Columna[] = [
  // Identificación
  { id: "solpedNumero", grupo: "Identificación", label: "N.º SOLPED", render: (f) => f.solpedNumero, sortValue: (f) => f.solpedNumero },
  {
    id: "fechaCreacion",
    grupo: "Identificación",
    label: "Fecha creación",
    render: (f) => formatDate(f.fechaCreacion),
    sortValue: (f) => f.fechaCreacion.getTime(),
  },
  { id: "tipo", grupo: "Identificación", label: "Tipo", render: (f) => (f.tipo === "COMPRA" ? "Compra" : "Servicio") },
  { id: "areaDetalle", grupo: "Identificación", label: "Área", render: (f) => f.areaDetalle },
  { id: "usuarioGenerador", grupo: "Identificación", label: "Usuario generador", render: (f) => f.usuarioGeneradorNombre ?? "—" },
  { id: "codigo", grupo: "Identificación", label: "Código", render: (f) => f.codigo, sortValue: (f) => f.codigo },
  { id: "descripcion", grupo: "Identificación", label: "Descripción", render: (f) => f.descripcion },
  { id: "unidadMedida", grupo: "Identificación", label: "U.M.", render: (f) => f.unidadMedida },

  // Estado (fuera de los 4 grupos del pedido -- resumen visual rápido, sección 6)
  {
    id: "estadoGeneral",
    grupo: "Estado",
    label: "Estado",
    render: (f) => <Badge variant={ESTADO_GENERAL_VARIANT[f.estadoGeneral]}>{ESTADO_GENERAL_LABEL[f.estadoGeneral]}</Badge>,
    sortValue: (f) => ESTADO_GENERAL_LABEL[f.estadoGeneral],
  },

  // Aprobación
  {
    id: "cantidadSolicitada",
    grupo: "Aprobación",
    label: "Cant. solicitada",
    numeric: true,
    render: (f) => formatCantidad(f.cantidadSolicitada),
    sortValue: (f) => f.cantidadSolicitada,
  },
  {
    id: "cantidadAprobada",
    grupo: "Aprobación",
    label: "Cant. aprobada",
    numeric: true,
    render: (f) => formatCantidad(f.cantidadAprobada),
    sortValue: (f) => f.cantidadAprobada,
  },
  {
    id: "cantidadRechazada",
    grupo: "Aprobación",
    label: "Cant. rechazada",
    numeric: true,
    render: (f) => formatCantidad(f.cantidadRechazada),
    sortValue: (f) => f.cantidadRechazada,
  },
  {
    id: "estadoAprobacion",
    grupo: "Aprobación",
    label: "Estado de aprobación",
    render: (f) => (
      <Badge variant={ESTADO_APROBACION_VARIANT[f.estadoAprobacion]}>{ESTADO_APROBACION_LABEL[f.estadoAprobacion]}</Badge>
    ),
    sortValue: (f) => ESTADO_APROBACION_LABEL[f.estadoAprobacion],
  },
  { id: "usuarioAprobador", grupo: "Aprobación", label: "Usuario que aprobó", render: (f) => f.usuarioAprobadorNombre ?? "—" },
  {
    id: "fechaAprobacion",
    grupo: "Aprobación",
    label: "Fecha de aprobación",
    render: (f) => fechaOGuion(f.fechaAprobacion),
    sortValue: (f) => f.fechaAprobacion?.getTime() ?? 0,
  },

  // Compras
  {
    id: "cantidadSinOC",
    grupo: "Compras",
    label: "Aprobada sin OC",
    numeric: true,
    render: (f) => formatCantidad(f.cantidadSinOC),
    sortValue: (f) => f.cantidadSinOC,
  },
  {
    id: "cantidadOrdenada",
    grupo: "Compras",
    label: "Vinculada a OC",
    numeric: true,
    render: (f) => formatCantidad(f.cantidadOrdenada),
    sortValue: (f) => f.cantidadOrdenada,
  },
  { id: "numeroOC", grupo: "Compras", label: "N.º de OC", render: (f) => f.numeroOC ?? "—" },
  { id: "proveedor", grupo: "Compras", label: "Proveedor", render: (f) => f.proveedorNombre ?? "—" },
  {
    id: "fechaGeneracionOC",
    grupo: "Compras",
    label: "Fecha generación OC",
    render: (f) => fechaOGuion(f.fechaGeneracionOC),
    sortValue: (f) => f.fechaGeneracionOC?.getTime() ?? 0,
  },
  { id: "usuarioGeneroOC", grupo: "Compras", label: "Generó la OC", render: (f) => f.usuarioGeneroOCNombre ?? "—" },
  { id: "usuarioAproboOC", grupo: "Compras", label: "Aprobó la OC", render: (f) => f.usuarioAproboOCNombre ?? "—" },
  {
    id: "fechaAprobacionOC",
    grupo: "Compras",
    label: "Fecha aprobación OC",
    render: (f) => fechaOGuion(f.fechaAprobacionOC),
    sortValue: (f) => f.fechaAprobacionOC?.getTime() ?? 0,
  },

  // Atención
  {
    id: "cantidadAtendida",
    grupo: "Atención",
    label: "Cant. atendida",
    numeric: true,
    render: (f) => formatCantidad(f.cantidadAtendida),
    sortValue: (f) => f.cantidadAtendida,
  },
  {
    id: "cantidadPendienteAtencion",
    grupo: "Atención",
    label: "Pendiente de atención",
    numeric: true,
    render: (f) => formatCantidad(f.cantidadPendienteAtencion),
    sortValue: (f) => f.cantidadPendienteAtencion,
  },
  {
    id: "fechaPrimeraAtencion",
    grupo: "Atención",
    label: "1.ª atención",
    render: (f) => fechaOGuion(f.fechaPrimeraAtencion),
    sortValue: (f) => f.fechaPrimeraAtencion?.getTime() ?? 0,
  },
  {
    id: "fechaUltimaAtencion",
    grupo: "Atención",
    label: "Última atención",
    render: (f) => fechaOGuion(f.fechaUltimaAtencion),
    sortValue: (f) => f.fechaUltimaAtencion?.getTime() ?? 0,
  },
  {
    id: "estadoAtencion",
    grupo: "Atención",
    label: "Estado de atención",
    render: (f) => <Badge variant={ESTADO_ATENCION_VARIANT[f.estadoAtencion]}>{ESTADO_ATENCION_SOLPED_LABEL[f.estadoAtencion]}</Badge>,
    sortValue: (f) => ESTADO_ATENCION_SOLPED_LABEL[f.estadoAtencion],
  },

  // Valorización
  {
    id: "precioReferencialSolped",
    grupo: "Valorización",
    label: "Precio ref. SOLPED",
    numeric: true,
    render: (f) => (f.precioReferencialSolped !== null ? formatMoneda(f.precioReferencialSolped, "USD") : "Sin precio referencial"),
    sortValue: (f) => f.precioReferencialSolped ?? -1,
  },
  {
    id: "valorizadoSolicitado",
    grupo: "Valorización",
    label: "Valorizado solicitado",
    numeric: true,
    render: (f) => usdOrGuion(f.valorizadoSolicitado),
    sortValue: (f) => f.valorizadoSolicitado ?? -1,
  },
  {
    id: "precioUnitarioOcEfectivo",
    grupo: "Valorización",
    label: "Precio unitario OC",
    numeric: true,
    render: (f) => usdOrGuion(f.precioUnitarioOcEfectivo),
    sortValue: (f) => f.precioUnitarioOcEfectivo ?? -1,
  },
  {
    id: "valorizadoCompradoUsd",
    grupo: "Valorización",
    label: "Valorizado comprado",
    numeric: true,
    render: (f) => formatMoneda(f.valorizadoCompradoUsd, "USD"),
    sortValue: (f) => f.valorizadoCompradoUsd,
  },
  {
    id: "valorizadoPendienteCompra",
    grupo: "Valorización",
    label: "Pendiente de compra",
    numeric: true,
    render: (f) => usdOrGuion(f.valorizadoPendienteCompra),
    sortValue: (f) => f.valorizadoPendienteCompra ?? -1,
  },
];

const GRUPOS = ["Identificación", "Estado", "Aprobación", "Compras", "Atención", "Valorización"] as const;

type Orden = { columna: string; direccion: "asc" | "desc" } | null;

export function TablaEstatusSolpeds({ filas }: { filas: FilaEstatusSolped[] }) {
  const [orden, setOrden] = useState<Orden>(null);

  // Ordenamiento del cliente SOLO sobre la página actual (ya paginada en el
  // servidor) -- mismo alcance simple que el resto de tablas del sistema,
  // ninguna tiene un componente de orden genérico server-side.
  const filasOrdenadas = useMemo(() => {
    if (!orden) return filas;
    const columna = COLUMNAS.find((c) => c.id === orden.columna);
    if (!columna?.sortValue) return filas;
    const signo = orden.direccion === "asc" ? 1 : -1;
    return [...filas].sort((a, b) => {
      const va = columna.sortValue!(a);
      const vb = columna.sortValue!(b);
      if (va < vb) return -1 * signo;
      if (va > vb) return 1 * signo;
      return 0;
    });
  }, [filas, orden]);

  function alHacerClicEnColumna(columnaId: string) {
    setOrden((actual) => {
      if (actual?.columna !== columnaId) return { columna: columnaId, direccion: "asc" };
      if (actual.direccion === "asc") return { columna: columnaId, direccion: "desc" };
      return null;
    });
  }

  if (filas.length === 0) {
    return <p className="rounded-lg border bg-card py-10 text-center text-sm text-muted-foreground">No hay ítems que coincidan con esos filtros.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table containerClassName="max-h-[70vh]">
        <TableHeader>
          <TableRow>
            {GRUPOS.map((grupo) => {
              const cantidad = COLUMNAS.filter((c) => c.grupo === grupo).length;
              return (
                <TableHead key={grupo} colSpan={cantidad} className="border-r text-center font-semibold">
                  {grupo}
                </TableHead>
              );
            })}
            <TableHead rowSpan={2} className="border-l text-right">
              Acciones
            </TableHead>
          </TableRow>
          <TableRow>
            {COLUMNAS.map((c) => (
              <TableHead
                key={c.id}
                numeric={c.numeric}
                className="cursor-pointer select-none whitespace-nowrap border-r"
                onClick={() => c.sortValue && alHacerClicEnColumna(c.id)}
              >
                <span className="inline-flex items-center gap-1">
                  {c.label}
                  {c.sortValue &&
                    (orden?.columna === c.id ? (
                      orden.direccion === "asc" ? (
                        <ArrowUp className="h-3 w-3" />
                      ) : (
                        <ArrowDown className="h-3 w-3" />
                      )
                    ) : (
                      <ArrowUpDown className="h-3 w-3 opacity-30" />
                    ))}
                </span>
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {filasOrdenadas.map((f) => (
            <TableRow key={f.id}>
              {COLUMNAS.map((c) => (
                <TableCell key={c.id} numeric={c.numeric} className="whitespace-nowrap border-r">
                  {c.render(f)}
                </TableCell>
              ))}
              <TableCell className="text-right">
                <TrazabilidadItemDialog fila={f} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
