"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fechaLocalHoy, horaLocalAhora } from "@/lib/utils";
import { crearMedidaCombustibleAction } from "@/lib/actions/medida-combustible-actions";
import { SustentosMedidaCombustibleField, type SustentoMedidaCombustible } from "./sustentos-medida-combustible-field";
import { calcularGalonesPorMedida, medidaMaximaCm, nombreCortoCombustible } from "@/lib/calculo-medida-combustible";

type AlmacenOpcion = { id: string; codigo: string; nombre: string };
type SkuOpcion = { id: string; codigo: string; descripcion: string };

export function AgregarMedidaDialog({ almacenes, skus }: { almacenes: AlmacenOpcion[]; skus: SkuOpcion[] }) {
  const [open, setOpen] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [almacenId, setAlmacenId] = useState("");
  const [skuId, setSkuId] = useState("");
  const [fechaContabilizacion, setFechaContabilizacion] = useState(fechaLocalHoy());
  const [medidaCm, setMedidaCm] = useState("");
  const [sustentos, setSustentos] = useState<SustentoMedidaCombustible[]>([]);

  const skuSeleccionado = skus.find((s) => s.id === skuId);
  const medidaMaxima = skuSeleccionado ? medidaMaximaCm(skuSeleccionado.codigo) : null;
  const galonesCalculados =
    skuSeleccionado && medidaCm !== "" ? calcularGalonesPorMedida(skuSeleccionado.codigo, Number(medidaCm)) : null;
  const stockCalculadoTexto =
    skuSeleccionado && galonesCalculados !== null
      ? `${galonesCalculados.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Gln ${nombreCortoCombustible(skuSeleccionado.codigo)}`
      : "—";

  function limpiarYCerrar() {
    setAlmacenId("");
    setSkuId("");
    setFechaContabilizacion(fechaLocalHoy());
    setMedidaCm("");
    setSustentos([]);
    setError(null);
    setOpen(false);
  }

  async function handleGuardar() {
    setError(null);
    setEnviando(true);
    try {
      const resultado = await crearMedidaCombustibleAction({
        almacenId,
        skuId,
        fechaContabilizacion: fechaContabilizacion as unknown as Date,
        medidaCm: Number(medidaCm),
        hora: horaLocalAhora(),
        sustentos,
      });
      if (resultado?.error) {
        setError(resultado.error);
        return;
      }
      toast.success("Medida registrada");
      limpiarYCerrar();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => (v ? setOpen(true) : limpiarYCerrar())}>
      <Button onClick={() => setOpen(true)}>
        <Plus className="mr-2 h-4 w-4" />
        Agregar Medida
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Medida Combustible</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="almacenId">Almacén de combustible</Label>
            <Select value={almacenId} onValueChange={setAlmacenId}>
              <SelectTrigger id="almacenId">
                <SelectValue placeholder="Selecciona..." />
              </SelectTrigger>
              <SelectContent>
                {almacenes.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.codigo} — {a.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="skuId">Combustible</Label>
            <Select value={skuId} onValueChange={setSkuId}>
              <SelectTrigger id="skuId">
                <SelectValue placeholder="Selecciona..." />
              </SelectTrigger>
              <SelectContent>
                {skus.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.codigo} — {s.descripcion}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="fechaRegistro">Fecha de registro</Label>
              <Input id="fechaRegistro" disabled value={fechaLocalHoy()} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="horaRegistro">Hora</Label>
              <Input id="horaRegistro" disabled value={horaLocalAhora()} />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="fechaContabilizacion">Fecha de contabilización</Label>
            <Input
              id="fechaContabilizacion"
              type="date"
              value={fechaContabilizacion}
              onChange={(e) => setFechaContabilizacion(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="medidaCm">Medida (cm)</Label>
              <Input
                id="medidaCm"
                type="number"
                step="0.01"
                min="0"
                max={medidaMaxima ?? undefined}
                value={medidaCm}
                onChange={(e) => setMedidaCm(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="stockGalones">Stock calculado (galones)</Label>
              <div
                id="stockGalones"
                className="flex h-10 items-center rounded-md border border-input bg-primary/10 px-3 text-sm font-semibold text-primary"
              >
                {stockCalculadoTexto}
              </div>
            </div>
          </div>

          <SustentosMedidaCombustibleField value={sustentos} onChange={setSustentos} />

          {error && <p className="text-sm font-medium text-destructive">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={limpiarYCerrar}>
              Cancelar
            </Button>
            <Button type="button" onClick={handleGuardar} disabled={enviando}>
              {enviando ? "Guardando..." : "Guardar"}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
