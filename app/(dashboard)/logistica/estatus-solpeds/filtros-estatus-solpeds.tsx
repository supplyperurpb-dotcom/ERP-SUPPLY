"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FiltroRangoFecha } from "@/components/shared/filtro-rango-fecha";
import { CATEGORIAS_COMPRA, AREAS_SOLPED } from "@/lib/constants/compras";
import {
  ESTADO_APROBACION_LABEL,
  ESTADO_COMPRA_LABEL,
  ESTADO_ATENCION_SOLPED_LABEL,
  type EstadoAprobacionSolped,
  type EstadoCompraSolped,
  type EstadoAtencionSolped,
  type FiltrosEstatusSolpeds,
} from "@/lib/estatus-solpeds";

// Mismo patrón que FiltrosTrazabilidadBar (app/(dashboard)/logistica/
// reportes-trazabilidad/filtros-trazabilidad.tsx): arma la URL a mano y
// navega en vez de un <form> GET nativo, porque los Select de shadcn no
// funcionan dentro de un form GET plano.
export function FiltrosEstatusSolpedsBar({ valores }: { valores: FiltrosEstatusSolpeds }) {
  const router = useRouter();
  const [form, setForm] = useState<FiltrosEstatusSolpeds>(valores);

  function actualizar<K extends keyof FiltrosEstatusSolpeds>(campo: K, valor: FiltrosEstatusSolpeds[K]) {
    setForm((actual) => ({ ...actual, [campo]: valor || undefined }));
  }

  function aplicar() {
    const params = new URLSearchParams();
    for (const [clave, valor] of Object.entries(form)) {
      if (valor) params.set(clave, valor);
    }
    router.push(`/logistica/estatus-solpeds${params.toString() ? `?${params.toString()}` : ""}`);
  }

  function limpiar() {
    setForm({});
    router.push("/logistica/estatus-solpeds");
  }

  const hayFiltro = Object.values(valores).some(Boolean);

  return (
    <div className="mb-6 space-y-3 rounded-lg border bg-card p-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="grid gap-1.5">
          <Label htmlFor="numeroSolped">N.º de SOLPED</Label>
          <Input
            id="numeroSolped"
            placeholder="Ej. SP-000000001"
            value={form.numeroSolped ?? ""}
            onChange={(e) => actualizar("numeroSolped", e.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="producto">Producto o servicio</Label>
          <Input
            id="producto"
            placeholder="Código o descripción"
            value={form.producto ?? ""}
            onChange={(e) => actualizar("producto", e.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="numeroOC">N.º de OC/OS</Label>
          <Input
            id="numeroOC"
            placeholder="Ej. OC-000004660"
            value={form.numeroOC ?? ""}
            onChange={(e) => actualizar("numeroOC", e.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="proveedor">Proveedor</Label>
          <Input
            id="proveedor"
            placeholder="Razón social"
            value={form.proveedor ?? ""}
            onChange={(e) => actualizar("proveedor", e.target.value)}
          />
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="solicitante">Solicitante</Label>
          <Input
            id="solicitante"
            placeholder="Usuario que generó la SOLPED"
            value={form.solicitante ?? ""}
            onChange={(e) => actualizar("solicitante", e.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label>Tipo</Label>
          <Select value={form.tipo ?? ""} onValueChange={(v) => actualizar("tipo", v as FiltrosEstatusSolpeds["tipo"])}>
            <SelectTrigger>
              <SelectValue placeholder="Todos" />
            </SelectTrigger>
            <SelectContent>
              {CATEGORIAS_COMPRA.map((c) => (
                <SelectItem key={c.valor} value={c.valor}>
                  {c.nombre}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label>Área</Label>
          <Select value={form.areaDetalle ?? ""} onValueChange={(v) => actualizar("areaDetalle", v)}>
            <SelectTrigger>
              <SelectValue placeholder="Todas" />
            </SelectTrigger>
            <SelectContent>
              {AREAS_SOLPED.map((a) => (
                <SelectItem key={a.valor} value={a.valor}>
                  {a.nombre}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="busqueda">Búsqueda general</Label>
          <Input
            id="busqueda"
            placeholder="Código, descripción o N.º SOLPED"
            value={form.busqueda ?? ""}
            onChange={(e) => actualizar("busqueda", e.target.value)}
          />
        </div>

        <div className="grid gap-1.5">
          <Label>Estado de aprobación</Label>
          <Select
            value={form.estadoAprobacion ?? ""}
            onValueChange={(v) => actualizar("estadoAprobacion", v as EstadoAprobacionSolped)}
          >
            <SelectTrigger>
              <SelectValue placeholder="Todos" />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(ESTADO_APROBACION_LABEL) as EstadoAprobacionSolped[]).map((e) => (
                <SelectItem key={e} value={e}>
                  {ESTADO_APROBACION_LABEL[e]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label>Estado de compra</Label>
          <Select value={form.estadoCompra ?? ""} onValueChange={(v) => actualizar("estadoCompra", v as EstadoCompraSolped)}>
            <SelectTrigger>
              <SelectValue placeholder="Todos" />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(ESTADO_COMPRA_LABEL) as EstadoCompraSolped[]).map((e) => (
                <SelectItem key={e} value={e}>
                  {ESTADO_COMPRA_LABEL[e]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label>Estado de atención</Label>
          <Select
            value={form.estadoAtencion ?? ""}
            onValueChange={(v) => actualizar("estadoAtencion", v as EstadoAtencionSolped)}
          >
            <SelectTrigger>
              <SelectValue placeholder="Todos" />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(ESTADO_ATENCION_SOLPED_LABEL) as EstadoAtencionSolped[]).map((e) => (
                <SelectItem key={e} value={e}>
                  {ESTADO_ATENCION_SOLPED_LABEL[e]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <FiltroRangoFecha
          desde={form.fechaDesde ?? ""}
          hasta={form.fechaHasta ?? ""}
          label="Fecha de creación"
          nombreDesde="fechaDesde"
          nombreHasta="fechaHasta"
          onChange={({ desde, hasta }) =>
            setForm((actual) => ({ ...actual, fechaDesde: desde || undefined, fechaHasta: hasta || undefined }))
          }
        />
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button type="button" variant="secondary" onClick={aplicar}>
          Filtrar
        </Button>
        {hayFiltro && (
          <Button type="button" variant="ghost" onClick={limpiar}>
            Limpiar filtro
          </Button>
        )}
        <Button type="button" variant="outline" className="ml-auto" asChild>
          <a href={`/api/excel/estatus-solpeds?${new URLSearchParams(valores as Record<string, string>).toString()}`}>
            <Download className="mr-2 h-4 w-4" />
            Exportar a Excel
          </a>
        </Button>
      </div>
    </div>
  );
}
