"use client";

import { Combobox } from "@/components/ui/combobox";

export type VehiculoOpcionCombobox = { id: string; placa: string; descripcion?: string | null; codigoEquipo?: string | null };

/** Selector con filtro por placa, usado al registrar un Consumo de un almacén de Combustible. */
export function VehiculoCombobox({
  vehiculos,
  value,
  onSelect,
}: {
  vehiculos: VehiculoOpcionCombobox[];
  value: string;
  onSelect: (vehiculo: VehiculoOpcionCombobox) => void;
}) {
  return (
    <Combobox
      items={vehiculos}
      value={value}
      onSelect={onSelect}
      ancho={420}
      placeholder="Busca por placa o descripción..."
      searchPlaceholder="Buscar por placa o descripción..."
      emptyMessage="Ningún vehículo coincide. Agrégalo en Listas &gt; Vehículos."
      itemKey={(v) => v.id}
      matchValue={(v) => v.placa}
      searchValue={(v) => `${v.placa} ${v.descripcion ?? ""} ${v.codigoEquipo ?? ""}`}
      renderSeleccionado={(v) => (
        <>
          <span className="font-mono">{v.placa}</span> — {v.descripcion ?? "Sin descripción"}
        </>
      )}
      renderItem={(v) => (
        <span className="truncate">
          <span className="font-mono">{v.placa}</span> — {v.descripcion ?? "Sin descripción"}
          {v.codigoEquipo ? ` (${v.codigoEquipo})` : ""}
        </span>
      )}
    />
  );
}
