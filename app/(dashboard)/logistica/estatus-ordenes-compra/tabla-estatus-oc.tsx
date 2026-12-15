"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCantidad, formatDate, formatMoneda } from "@/lib/utils";
import {
  ESTADO_ATENCION_OC_LABEL,
  ESTADO_GENERAL_OC_LABEL,
  ESTADO_GENERAL_OC_VARIANT,
  type EstadoAtencionOC,
  type FilaEstatusOC,
} from "@/lib/estatus-ordenes-compra";
import { TrazabilidadItemDialog } from "./trazabilidad-item-dialog";

const ESTADO_ATENCION_VARIANT: Record<EstadoAtencionOC, BadgeProps["variant"]> = {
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
  render: (f: FilaEstatusOC) => React.ReactNode;
  sortValue?: (f: FilaEstatusOC) => string | number;
};

const COLUMNAS: Columna[] = [
  // Identificación
  { id: "ocNumero", grupo: "Identificación", label: "N.º OC/OS", render: (f) => f.ocNumero, sortValue: (f) => f.ocNumero },
  { id: "ocCategoria", grupo: "Identificación", label: "Tipo", render: (f) => (f.ocCategoria === "COMPRA" ? "Compra" : "Servicio") },
  {
    id: "ocFecha",
    grupo: "Identificación",
    label: "Fecha generación",
    render: (f) => formatDate(f.ocFecha),
    sortValue: (f) => f.ocFecha.getTime(),
  },
  { id: "proveedor", grupo: "Identificación", label: "Proveedor", render: (f) => f.proveedorNombre },
  { id: "usuarioGenero", grupo: "Identificación", label: "Generó la OC", render: (f) => f.usuarioGeneroNombre ?? "—" },
  { id: "usuarioAprobo", grupo: "Identificación", label: "Aprobó la OC", render: (f) => f.usuarioAproboNombre ?? "—" },
  {
    id: "fechaAprobacion",
    grupo: "Identificación",
    label: "Fecha aprobación",
    render: (f) => fechaOGuion(f.fechaAprobacion),
    sortValue: (f) => f.fechaAprobacion?.getTime() ?? 0,
  },
  { id: "codigo", grupo: "Identificación", label: "Código", render: (f) => f.codigo, sortValue: (f) => f.codigo },
  { id: "descripcion", grupo: "Identificación", label: "Descripción", render: (f) => f.descripcion },
  { id: "unidadMedida", grupo: "Identificación", label: "U.M.", render: (f) => f.unidadMedida },

  // Estado
  {
    id: "estadoGeneral",
    grupo: "Estado",
    label: "Estado",
    render: (f) => <Badge variant={ESTADO_GENERAL_OC_VARIANT[f.estadoGeneral]}>{ESTADO_GENERAL_OC_LABEL[f.estadoGeneral]}</Badge>,
    sortValue: (f) => ESTADO_GENERAL_OC_LABEL[f.estadoGeneral],
  },

  // Origen (Solped)
  { id: "solpedNumero", grupo: "Origen", label: "N.º SOLPED", render: (f) => f.solpedNumero ?? "Orden Directa" },
  { id: "usuarioSolicitante", grupo: "Origen", label: "Solicitante", render: (f) => f.usuarioSolicitanteNombre ?? "—" },
  {
    id: "fechaSolicitud",
    grupo: "Origen",
    label: "Fecha de solicitud",
    render: (f) => fechaOGuion(f.fechaSolicitud),
    sortValue: (f) => f.fechaSolicitud?.getTime() ?? 0,
  },
  {
    id: "cantidadSolicitadaOriginal",
    grupo: "Origen",
    label: "Cant. solicitada original",
    numeric: true,
    render: (f) => (f.cantidadSolicitadaOriginal !== null ? formatCantidad(f.cantidadSolicitadaOriginal) : "—"),
    sortValue: (f) => f.cantidadSolicitadaOriginal ?? -1,
  },

  // Cantidad / Valorización
  {
    id: "cantidad",
    grupo: "Cantidad / Valorización",
    label: "Cantidad",
    numeric: true,
    render: (f) => formatCantidad(f.cantidad),
    sortValue: (f) => f.cantidad,
  },
  {
    id: "precioUnitario",
    grupo: "Cantidad / Valorización",
    label: "Precio unitario",
    numeric: true,
    render: (f) => formatMoneda(f.precioUnitario, f.ocMoneda),
    sortValue: (f) => f.precioUnitario,
  },
  {
    id: "subtotalUsd",
    grupo: "Cantidad / Valorización",
    label: "Subtotal (USD)",
    numeric: true,
    render: (f) => formatMoneda(f.subtotalUsd, "USD"),
    sortValue: (f) => f.subtotalUsd,
  },
  {
    id: "valorizadoAtendidoUsd",
    grupo: "Cantidad / Valorización",
    label: "Valorizado atendido (USD)",
    numeric: true,
    render: (f) => formatMoneda(f.valorizadoAtendidoUsd, "USD"),
    sortValue: (f) => f.valorizadoAtendidoUsd,
  },
  {
    id: "valorizadoPendienteUsd",
    grupo: "Cantidad / Valorización",
    label: "Valorizado pendiente (USD)",
    numeric: true,
    render: (f) => formatMoneda(f.valorizadoPendienteUsd, "USD"),
    sortValue: (f) => f.valorizadoPendienteUsd,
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
    render: (f) => <Badge variant={ESTADO_ATENCION_VARIANT[f.estadoAtencion]}>{ESTADO_ATENCION_OC_LABEL[f.estadoAtencion]}</Badge>,
    sortValue: (f) => ESTADO_ATENCION_OC_LABEL[f.estadoAtencion],
  },
];

const GRUPOS = ["Identificación", "Estado", "Origen", "Cantidad / Valorización", "Atención"] as const;

type Orden = { columna: string; direccion: "asc" | "desc" } | null;

export function TablaEstatusOC({ filas }: { filas: FilaEstatusOC[] }) {
  const [orden, setOrden] = useState<Orden>(null);

  // Ordenamiento del cliente SOLO sobre la página actual (ya paginada en el
  // servidor) -- mismo alcance que TablaEstatusSolpeds.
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
    return (
      <p className="rounded-lg border bg-card py-10 text-center text-sm text-muted-foreground">
        No hay ítems que coincidan con esos filtros.
      </p>
    );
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
