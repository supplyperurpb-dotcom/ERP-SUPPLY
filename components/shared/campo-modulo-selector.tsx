"use client";

import { useMemo } from "react";
import { ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Command, CommandGroup, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { combinarCampoModulo, separarCampoModulo, type CampoCostos } from "@/lib/listas";

// Selector de Campo + Módulo(s) para líneas de Solicitud de Pedido/Despacho,
// Orden de Compra/Servicio y Consumo de Almacén (pedido explícito,
// 2026-12-03) — NO se usa en Acopio. El Módulo permite elegir varios a la
// vez y se muestran concatenados en el recuadro (ej. "M01, M03"); las
// opciones de Módulo dependen del Campo elegido (vienen de la lista
// Módulos Costos, ver obtenerCamposCostosAgrupados).
export function CampoModuloSelector({
  camposCostos,
  value,
  onChange,
}: {
  camposCostos: CampoCostos[];
  value: string;
  onChange: (valor: string) => void;
}) {
  const { campo, modulos: modulosSeleccionados } = useMemo(() => separarCampoModulo(value, camposCostos), [value, camposCostos]);
  const modulosDisponibles = camposCostos.find((c) => c.campo === campo)?.modulos ?? [];

  function cambiarCampo(nuevoCampo: string) {
    // Al cambiar de Campo se pierden los módulos elegidos: son de otro
    // campo y ya no aplican.
    onChange(combinarCampoModulo(nuevoCampo, []));
  }

  function alternarModulo(modulo: string) {
    const nuevos = modulosSeleccionados.includes(modulo)
      ? modulosSeleccionados.filter((m) => m !== modulo)
      : [...modulosSeleccionados, modulo];
    onChange(combinarCampoModulo(campo, nuevos));
  }

  const textoModulo = modulosSeleccionados.length > 0 ? modulosSeleccionados.join(", ") : "Selecciona...";

  return (
    <div className="flex gap-2">
      <Select value={campo} onValueChange={cambiarCampo}>
        <SelectTrigger className="w-[150px] shrink-0">
          <SelectValue placeholder="Campo" />
        </SelectTrigger>
        <SelectContent>
          {camposCostos.map((c) => (
            <SelectItem key={c.campo} value={c.campo}>
              {c.campo}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {modulosDisponibles.length > 0 && (
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" role="combobox" type="button" className="w-[140px] justify-between font-normal">
              <span className="truncate">{textoModulo}</span>
              <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-40 p-0" align="start">
            <Command>
              <CommandList>
                <CommandGroup>
                  {modulosDisponibles.map((modulo) => {
                    const marcado = modulosSeleccionados.includes(modulo);
                    return (
                      <CommandItem key={modulo} onSelect={() => alternarModulo(modulo)} className="cursor-pointer gap-2">
                        <Checkbox checked={marcado} onCheckedChange={() => alternarModulo(modulo)} />
                        <span>{modulo}</span>
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
