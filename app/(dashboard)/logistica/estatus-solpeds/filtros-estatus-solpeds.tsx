"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FiltroRangoFecha } from "@/components/shared/filtro-rango-fecha";
import { CATEGORIAS_COMPRA } from "@/lib/constants/compras";
import type { FiltrosEstatusSolpeds } from "@/lib/estatus-solpeds";

function paramsDe(filtros: FiltrosEstatusSolpeds): string {
  const params = new URLSearchParams();
  for (const [clave, valor] of Object.entries(filtros)) {
    if (valor) params.set(clave, valor);
  }
  return params.toString();
}

// Pedido explícito: filtra por coincidencia sin necesidad de un botón
// "Filtrar" -- Tipo y Fecha navegan de inmediato al cambiar; la búsqueda
// de texto libre espera una pausa corta al escribir (debounce) para no
// navegar en cada tecla. Un solo campo de búsqueda cubre N° de SOLPED,
// N° de OC/OS, código y nombre del producto (ver busqueda en
// lib/estatus-solpeds.ts).
export function FiltrosEstatusSolpedsBar({ valores }: { valores: FiltrosEstatusSolpeds }) {
  const router = useRouter();
  const [form, setForm] = useState<FiltrosEstatusSolpeds>(valores);
  const esPrimerRender = useRef(true);

  function navegarA(filtros: FiltrosEstatusSolpeds) {
    const qs = paramsDe(filtros);
    router.push(`/logistica/estatus-solpeds${qs ? `?${qs}` : ""}`);
  }

  useEffect(() => {
    if (esPrimerRender.current) {
      esPrimerRender.current = false;
      return;
    }
    const id = setTimeout(() => navegarA(form), 400);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo debe reaccionar a la búsqueda de texto, no a cada cambio de `form`
  }, [form.busqueda]);

  function actualizarYNavegar<K extends keyof FiltrosEstatusSolpeds>(campo: K, valor: FiltrosEstatusSolpeds[K]) {
    const nuevo = { ...form, [campo]: valor || undefined };
    setForm(nuevo);
    navegarA(nuevo);
  }

  function limpiar() {
    setForm({});
    router.push("/logistica/estatus-solpeds");
  }

  const hayFiltro = Object.values(valores).some(Boolean);

  return (
    <div className="mb-6 space-y-3 rounded-lg border bg-card p-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="grid gap-1.5">
          <Label htmlFor="busqueda">Buscar por N.º de SOLPED, N.º de OC/OS, código o producto</Label>
          <Input
            id="busqueda"
            placeholder="Ej. SP-000000001, OC-000004660, NIXPRO..."
            value={form.busqueda ?? ""}
            onChange={(e) => setForm((actual) => ({ ...actual, busqueda: e.target.value || undefined }))}
          />
        </div>
        <div className="grid gap-1.5">
          <Label>Tipo</Label>
          <Select
            value={form.tipo ?? ""}
            onValueChange={(v) => actualizarYNavegar("tipo", v as FiltrosEstatusSolpeds["tipo"])}
          >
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
        <FiltroRangoFecha
          desde={form.fechaDesde ?? ""}
          hasta={form.fechaHasta ?? ""}
          label="Fecha de creación"
          nombreDesde="fechaDesde"
          nombreHasta="fechaHasta"
          onChange={({ desde, hasta }) => {
            const nuevo = { ...form, fechaDesde: desde || undefined, fechaHasta: hasta || undefined };
            setForm(nuevo);
            navegarA(nuevo);
          }}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        {hayFiltro && (
          <Button type="button" variant="ghost" onClick={limpiar}>
            Limpiar filtro
          </Button>
        )}
        <Button type="button" variant="outline" className="ml-auto" asChild>
          <a href={`/api/excel/estatus-solpeds?${paramsDe(valores)}`}>
            <Download className="mr-2 h-4 w-4" />
            Exportar a Excel
          </a>
        </Button>
      </div>
    </div>
  );
}
