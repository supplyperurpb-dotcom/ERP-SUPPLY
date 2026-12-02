"use client";

import { useRef, useState } from "react";
import { useFieldArray, useForm, useWatch, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { Package, PackagePlus, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatKg, formatCantidad } from "@/lib/utils";
import { separacionPalletSchema, type SeparacionPalletInput } from "@/lib/validations/separacion-pallet";
import { separarPalletIndustrialAction, type PalletResultadoSeparacion } from "@/lib/actions/separacion-pallet-actions";
import { CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET as CAPACIDAD_MAXIMA } from "@/lib/constants/pallet";
import { TIPOS_PRODUCTO_INDUSTRIAL, VARIEDADES_INDUSTRIAL } from "@/lib/constants/industrial";
import type { OrigenPalletIndustrial } from "@prisma/client";

type TipoBandejaOption = { id: string; nombre: string; pesoTaraKg: string };
type TipoPalletOption = { id: string; nombre: string; pesoTaraKg: string };
type PalletAbierto = { id: string; numero: string; cantidadBandejas: number };
type PalletNuevo = { tempId: string; etiqueta: string };

type PalletOrigen = {
  id: string;
  numero: string;
  origen: OrigenPalletIndustrial;
  variedad: string;
  tipoProducto: string;
  fechaCosecha: string;
  cantidadBandejas: number;
  pesoNetoKg: number;
  tarjaNumero: string | null;
};

// Radix Select no permite un SelectItem con value="" (lo reserva para el
// placeholder), así que se usa este sentinel para representar "sin pallet".
const SIN_PALLET = "__sin_pallet__";

// Tolerancia solo para errores de coma flotante, igual que en el server
// action (ver lib/actions/separacion-pallet-actions.ts) — nunca una
// tolerancia real: el pedido explícito es que el peso neto distribuido
// sea EXACTO al original.
const EPSILON_KG = 0.0005;

const ORIGEN_LABEL: Record<OrigenPalletIndustrial, string> = {
  DESCARTE_CAMPO: "Descarte Campo",
  DESCARTE_PLANTA: "Descarte Planta",
  SEPARACION: "Separación",
};

export function SeparacionTarjaForm({
  palletOrigen,
  tiposBandeja,
  tiposPallet,
  palletsAbiertos,
}: {
  palletOrigen: PalletOrigen;
  tiposBandeja: TipoBandejaOption[];
  tiposPallet: TipoPalletOption[];
  palletsAbiertos: PalletAbierto[];
}) {
  const taraPorTipo = new Map(tiposBandeja.map((t) => [t.id, Number(t.pesoTaraKg)]));
  const taraPorTipoPallet = new Map(tiposPallet.map((t) => [t.id, Number(t.pesoTaraKg)]));

  // La tarja original puede traer "Descarte Campo" (si viene de Ingreso de
  // Materia Prima) — eso no es una opción elegible para las tarjas nuevas,
  // así que el default cae a "Descarte Planta" en ese caso.
  const tipoProductoHeredado = (TIPOS_PRODUCTO_INDUSTRIAL as readonly string[]).includes(palletOrigen.tipoProducto)
    ? (palletOrigen.tipoProducto as (typeof TIPOS_PRODUCTO_INDUSTRIAL)[number])
    : TIPOS_PRODUCTO_INDUSTRIAL[0];

  const lineaVacia = {
    variedad: palletOrigen.variedad,
    fechaCosecha: palletOrigen.fechaCosecha as unknown as Date,
    tipoProducto: tipoProductoHeredado,
    tipoBandejaId: "",
    tipoPalletId: "",
    cantidadBandejas: 0,
    pesoBrutoTotalKg: 0,
    pesoNetoGrKg: undefined,
    palletAsignado: "",
  };

  const [palletsNuevos, setPalletsNuevos] = useState<PalletNuevo[]>([]);
  const [lineaDialogoAbierto, setLineaDialogoAbierto] = useState<number | null>(null);
  const contadorPalletNuevo = useRef(0);
  const [resultado, setResultado] = useState<PalletResultadoSeparacion[] | null>(null);

  const form = useForm<SeparacionPalletInput>({
    resolver: zodResolver(separacionPalletSchema),
    defaultValues: { lineas: [lineaVacia, lineaVacia] },
  });

  const { fields, append, remove } = useFieldArray({ control: form.control, name: "lineas" });
  const lineas = useWatch({ control: form.control, name: "lineas" }) ?? [];

  const filasCalculadas = lineas.map((linea) => {
    const taraUnitaria = taraPorTipo.get(linea?.tipoBandejaId ?? "") ?? 0;
    const taraPallet = linea?.tipoPalletId ? taraPorTipoPallet.get(linea.tipoPalletId) ?? 0 : 0;
    const cantidad = Number(linea?.cantidadBandejas) || 0;
    const pesoBruto = Number(linea?.pesoBrutoTotalKg) || 0;
    const pesoTara = cantidad * taraUnitaria + taraPallet;
    const pesoNeto = pesoBruto - pesoTara;
    return { pesoTara, pesoNeto };
  });

  const totales = filasCalculadas.reduce(
    (acc, fila, i) => ({
      cantidadBandejas: acc.cantidadBandejas + (Number(lineas[i]?.cantidadBandejas) || 0),
      pesoBruto: acc.pesoBruto + (Number(lineas[i]?.pesoBrutoTotalKg) || 0),
      pesoNeto: acc.pesoNeto + fila.pesoNeto,
    }),
    { cantidadBandejas: 0, pesoBruto: 0, pesoNeto: 0 }
  );

  // Pendiente > 0: falta distribuir. Pendiente < 0: se excedió el original.
  const pendiente = Math.round((palletOrigen.pesoNetoKg - totales.pesoNeto) * 1000) / 1000;
  const distribucionExacta = Math.abs(pendiente) <= EPSILON_KG;

  // Bandejas ya asignadas a cada pallet abierto/nuevo *dentro de este mismo
  // formulario* (para calcular cuánto espacio le queda a cada uno en vivo).
  function bandejasAsignadasEnFormulario(destino: string, excluirIndex?: number) {
    return lineas.reduce((acc, p, i) => {
      if (i === excluirIndex) return acc;
      return p?.palletAsignado === destino ? acc + (Number(p.cantidadBandejas) || 0) : acc;
    }, 0);
  }

  function etiquetaAsignacion(valor: string | undefined): string | null {
    if (!valor) return null;
    const [tipo, id] = valor.split(":");
    if (tipo === "nuevo") return palletsNuevos.find((p) => p.tempId === id)?.etiqueta ?? null;
    if (tipo === "existente") return palletsAbiertos.find((p) => p.id === id)?.numero ?? null;
    return null;
  }

  function crearPalletNuevo(index: number) {
    contadorPalletNuevo.current += 1;
    const tempId = `t${contadorPalletNuevo.current}`;
    const etiqueta = `Pallet nuevo #${contadorPalletNuevo.current}`;
    setPalletsNuevos((prev) => [...prev, { tempId, etiqueta }]);
    form.setValue(`lineas.${index}.palletAsignado`, `nuevo:${tempId}`, { shouldValidate: true });
  }

  function asignarPalletExistente(index: number, destino: string) {
    form.setValue(`lineas.${index}.palletAsignado`, destino, { shouldValidate: true });
    setLineaDialogoAbierto(null);
  }

  function quitarAsignacion(index: number) {
    const valorActual = lineas[index]?.palletAsignado;
    form.setValue(`lineas.${index}.palletAsignado`, "", { shouldValidate: true });

    if (valorActual?.startsWith("nuevo:")) {
      const tempId = valorActual.slice("nuevo:".length);
      const otraLineaLoUsa = lineas.some((p, i) => i !== index && p?.palletAsignado === valorActual);
      if (!otraLineaLoUsa) {
        setPalletsNuevos((prev) => prev.filter((p) => p.tempId !== tempId));
      }
    }
  }

  async function onSubmit(data: SeparacionPalletInput) {
    let res;
    try {
      res = await separarPalletIndustrialAction(palletOrigen.id, data);
    } catch (err) {
      console.error("Error al separar la tarja:", err);
      const detalle = err instanceof Error ? err.message : String(err);
      toast.error(`No se pudo guardar: ${detalle}`);
      return;
    }
    if (res?.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Separación realizada correctamente");
    setResultado(res?.pallets ?? []);
  }

  const opcionesDialogo =
    lineaDialogoAbierto === null
      ? { abiertos: [], nuevos: [] }
      : {
          abiertos: palletsAbiertos
            .map((p) => ({
              ...p,
              restante: CAPACIDAD_MAXIMA - p.cantidadBandejas - bandejasAsignadasEnFormulario(`existente:${p.id}`, lineaDialogoAbierto),
            }))
            .filter((p) => p.restante > 0),
          nuevos: palletsNuevos
            .map((p) => ({
              ...p,
              restante: CAPACIDAD_MAXIMA - bandejasAsignadasEnFormulario(`nuevo:${p.tempId}`, lineaDialogoAbierto),
            }))
            .filter((p) => p.restante > 0),
        };

  if (resultado) {
    const totalBandejasResultado = resultado.reduce((acc, p) => acc + p.cantidadBandejas, 0);
    const totalNetoResultado = resultado.reduce((acc, p) => acc + Number(p.pesoNetoKg), 0);
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base text-primary">Separación realizada correctamente</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nueva tarja</TableHead>
                <TableHead>Tipo de producto</TableHead>
                <TableHead>Bandejas</TableHead>
                <TableHead>Peso neto</TableHead>
                <TableHead className="text-right">Detalle</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {resultado.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-medium">{p.numero}</TableCell>
                  <TableCell>{p.tipoProducto}</TableCell>
                  <TableCell>{formatCantidad(p.cantidadBandejas)}</TableCell>
                  <TableCell>{formatKg(Number(p.pesoNetoKg))}</TableCell>
                  <TableCell className="text-right">
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/acopio/tarjas-industrial/${p.id}`}>Ver</Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="flex justify-end gap-6 border-t pt-4 text-sm">
            <p>
              Total bandejas: <span className="font-medium">{formatCantidad(totalBandejasResultado)}</span>
            </p>
            <p>
              Total peso neto: <span className="font-semibold text-primary">{formatKg(totalNetoResultado)}</span>
            </p>
          </div>
          <div className="flex gap-2">
            <Button asChild>
              <Link href={`/acopio/tarjas-industrial/${palletOrigen.id}`}>Volver al detalle de {palletOrigen.numero}</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/acopio/tarjas-industrial">Ir al listado</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Tarja original</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <Dato label="N.º de tarja/pallet" valor={palletOrigen.numero} />
          <Dato label="Origen" valor={ORIGEN_LABEL[palletOrigen.origen]} />
          <Dato label="Variedad" valor={palletOrigen.variedad || "—"} />
          <Dato label="Tipo de producto" valor={palletOrigen.tipoProducto} />
          <Dato label="Fecha de cosecha" valor={palletOrigen.fechaCosecha} />
          <Dato label="N.º de bandejas" valor={formatCantidad(palletOrigen.cantidadBandejas)} />
          <Dato label="Peso neto" valor={formatKg(palletOrigen.pesoNetoKg)} />
          <Dato label="Tarja" valor={palletOrigen.tarjaNumero ?? "— (no generada)"} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle className="text-base">Separación de tarja</CardTitle>
            <p className="text-sm text-muted-foreground">
              Cada línea genera una tarja nueva (máximo {CAPACIDAD_MAXIMA} bandejas por pallet).
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => append(lineaVacia)}>
            <Plus className="mr-2 h-4 w-4" />
            Agregar línea
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {fields.map((field, index) => {
            const asignacion = etiquetaAsignacion(lineas[index]?.palletAsignado);
            return (
              <div key={field.id} className="rounded-lg border p-4">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-sm font-semibold">Línea {index + 1}</p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={fields.length === 1}
                    onClick={() => {
                      const valorActual = lineas[index]?.palletAsignado;
                      if (valorActual?.startsWith("nuevo:")) {
                        const tempId = valorActual.slice("nuevo:".length);
                        const otraLineaLoUsa = lineas.some((p, i) => i !== index && p?.palletAsignado === valorActual);
                        if (!otraLineaLoUsa) {
                          setPalletsNuevos((prev) => prev.filter((p) => p.tempId !== tempId));
                        }
                      }
                      remove(index);
                    }}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Variedad</Label>
                    <Controller
                      control={form.control}
                      name={`lineas.${index}.variedad`}
                      render={({ field: selectField }) => (
                        <Select value={selectField.value} onValueChange={selectField.onChange}>
                          <SelectTrigger>
                            <SelectValue placeholder="Selecciona..." />
                          </SelectTrigger>
                          <SelectContent>
                            {VARIEDADES_INDUSTRIAL.map((v) => (
                              <SelectItem key={v} value={v}>
                                {v}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                    {form.formState.errors.lineas?.[index]?.variedad && (
                      <p className="text-xs font-medium text-destructive">{form.formState.errors.lineas[index]?.variedad?.message}</p>
                    )}
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Tipo de producto</Label>
                    <Controller
                      control={form.control}
                      name={`lineas.${index}.tipoProducto`}
                      render={({ field: selectField }) => (
                        <Select value={selectField.value} onValueChange={selectField.onChange}>
                          <SelectTrigger>
                            <SelectValue placeholder="Selecciona..." />
                          </SelectTrigger>
                          <SelectContent>
                            {TIPOS_PRODUCTO_INDUSTRIAL.map((t) => (
                              <SelectItem key={t} value={t}>
                                {t}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                    {form.formState.errors.lineas?.[index]?.tipoProducto && (
                      <p className="text-xs font-medium text-destructive">{form.formState.errors.lineas[index]?.tipoProducto?.message}</p>
                    )}
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Fecha de cosecha</Label>
                    <Input type="date" {...form.register(`lineas.${index}.fechaCosecha`)} />
                    {form.formState.errors.lineas?.[index]?.fechaCosecha && (
                      <p className="text-xs font-medium text-destructive">{form.formState.errors.lineas[index]?.fechaCosecha?.message}</p>
                    )}
                  </div>
                </div>

                <Separator className="my-3" />

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-xs">Tipo de bandeja</Label>
                    <Controller
                      control={form.control}
                      name={`lineas.${index}.tipoBandejaId`}
                      render={({ field: selectField }) => (
                        <Select value={selectField.value} onValueChange={selectField.onChange}>
                          <SelectTrigger>
                            <SelectValue placeholder="Selecciona..." />
                          </SelectTrigger>
                          <SelectContent>
                            {tiposBandeja.map((t) => (
                              <SelectItem key={t.id} value={t.id}>
                                {t.nombre}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                    {form.formState.errors.lineas?.[index]?.tipoBandejaId && (
                      <p className="text-xs font-medium text-destructive">{form.formState.errors.lineas[index]?.tipoBandejaId?.message}</p>
                    )}
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Tipo de pallet (opcional)</Label>
                    <Controller
                      control={form.control}
                      name={`lineas.${index}.tipoPalletId`}
                      render={({ field: selectField }) => (
                        <Select
                          value={selectField.value || SIN_PALLET}
                          onValueChange={(valor) => selectField.onChange(valor === SIN_PALLET ? "" : valor)}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Sin pallet" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={SIN_PALLET}>Sin pallet</SelectItem>
                            {tiposPallet.map((t) => (
                              <SelectItem key={t.id} value={t.id}>
                                {t.nombre}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Cant. bandejas</Label>
                    <Controller
                      control={form.control}
                      name={`lineas.${index}.cantidadBandejas`}
                      render={({ field }) => <NumberInput value={String(field.value ?? "")} onChange={field.onChange} />}
                    />
                    {form.formState.errors.lineas?.[index]?.cantidadBandejas && (
                      <p className="text-xs font-medium text-destructive">{form.formState.errors.lineas[index]?.cantidadBandejas?.message}</p>
                    )}
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Peso Bruto Acopio (kg)</Label>
                    <Controller
                      control={form.control}
                      name={`lineas.${index}.pesoBrutoTotalKg`}
                      render={({ field }) => <NumberInput value={String(field.value ?? "")} onChange={field.onChange} />}
                    />
                    {form.formState.errors.lineas?.[index]?.pesoBrutoTotalKg && (
                      <p className="text-xs font-medium text-destructive">{form.formState.errors.lineas[index]?.pesoBrutoTotalKg?.message}</p>
                    )}
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Peso Neto GR (kg)</Label>
                    <Controller
                      control={form.control}
                      name={`lineas.${index}.pesoNetoGrKg`}
                      render={({ field }) => (
                        <NumberInput
                          value={field.value === undefined || field.value === null ? "" : String(field.value)}
                          onChange={field.onChange}
                        />
                      )}
                    />
                    {form.formState.errors.lineas?.[index]?.pesoNetoGrKg && (
                      <p className="text-xs font-medium text-destructive">{form.formState.errors.lineas[index]?.pesoNetoGrKg?.message}</p>
                    )}
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <span>Tara: {formatKg(filasCalculadas[index]?.pesoTara ?? 0)}</span>
                  <span className="font-semibold text-primary">Peso Neto Acopio: {formatKg(filasCalculadas[index]?.pesoNeto ?? 0)}</span>
                </div>

                <Separator className="my-3" />

                <div className="flex flex-wrap items-center gap-2">
                  <Label className="text-xs">Pallet asignado</Label>
                  {asignacion ? (
                    <>
                      <Badge variant="outline" className="gap-1">
                        <Package className="h-3 w-3" />
                        {asignacion}
                      </Badge>
                      <Button type="button" variant="ghost" size="sm" onClick={() => quitarAsignacion(index)}>
                        Cambiar
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button type="button" variant="outline" size="sm" onClick={() => crearPalletNuevo(index)}>
                        <PackagePlus className="mr-2 h-4 w-4" />
                        Crear pallet nuevo
                      </Button>
                      <Button type="button" variant="outline" size="sm" onClick={() => setLineaDialogoAbierto(index)}>
                        <Package className="mr-2 h-4 w-4" />
                        Asignar a pallet existente
                      </Button>
                    </>
                  )}
                </div>
                {form.formState.errors.lineas?.[index]?.palletAsignado && (
                  <p className="mt-1 text-xs font-medium text-destructive">{form.formState.errors.lineas[index]?.palletAsignado?.message}</p>
                )}
              </div>
            );
          })}

          <div className="flex flex-col items-end gap-1 border-t pt-4 text-sm">
            <p>
              Total de bandejas: <span className="font-medium">{formatCantidad(totales.cantidadBandejas)}</span>
            </p>
            <p>
              Peso Bruto Acopio total: <span className="font-medium">{formatKg(totales.pesoBruto)}</span>
            </p>
            <p className="text-base">
              Peso Neto Acopio total: <span className="font-semibold text-primary">{formatKg(totales.pesoNeto)}</span>
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Control de peso neto</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-6 text-sm">
          <p>
            Peso neto original: <span className="font-medium">{formatKg(palletOrigen.pesoNetoKg)}</span>
          </p>
          <p>
            Peso neto distribuido: <span className="font-medium">{formatKg(totales.pesoNeto)}</span>
          </p>
          <p>
            Peso neto pendiente: <span className="font-medium">{formatKg(Math.abs(pendiente))}</span>
          </p>
          <Badge variant={distribucionExacta ? "success" : pendiente > 0 ? "secondary" : "destructive"}>
            {distribucionExacta ? "Exacto" : pendiente > 0 ? "Falta distribuir" : "Excede el original"}
          </Badge>
        </CardContent>
      </Card>

      <Dialog open={lineaDialogoAbierto !== null} onOpenChange={(open) => !open && setLineaDialogoAbierto(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Asignar a pallet existente</DialogTitle>
            <DialogDescription>Solo se muestran pallets Industrial abiertos con espacio disponible.</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {opcionesDialogo.nuevos.length > 0 && (
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Nuevos en este formulario</p>
                <div className="space-y-1">
                  {opcionesDialogo.nuevos.map((p) => (
                    <button
                      key={p.tempId}
                      type="button"
                      onClick={() => lineaDialogoAbierto !== null && asignarPalletExistente(lineaDialogoAbierto, `nuevo:${p.tempId}`)}
                      className="flex w-full items-center justify-between rounded-md border px-3 py-2 text-left text-sm hover:bg-accent"
                    >
                      <span>{p.etiqueta}</span>
                      <span className="text-muted-foreground">quedan {p.restante}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Pallets Industrial abiertos</p>
              {opcionesDialogo.abiertos.length === 0 ? (
                <p className="text-sm text-muted-foreground">No hay pallets Industrial abiertos con espacio disponible.</p>
              ) : (
                <div className="space-y-1">
                  {opcionesDialogo.abiertos.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => lineaDialogoAbierto !== null && asignarPalletExistente(lineaDialogoAbierto, `existente:${p.id}`)}
                      className="flex w-full items-center justify-between rounded-md border px-3 py-2 text-left text-sm hover:bg-accent"
                    >
                      <span>{p.numero}</span>
                      <span className="text-muted-foreground">quedan {p.restante}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" asChild>
          <Link href={`/acopio/tarjas-industrial/${palletOrigen.id}`}>Cancelar</Link>
        </Button>
        <Button type="submit" disabled={form.formState.isSubmitting || !distribucionExacta}>
          {form.formState.isSubmitting ? "Guardando..." : "Guardar separación"}
        </Button>
      </div>
    </form>
  );
}

function Dato({ label, valor }: { label: string; valor: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-medium">{valor}</p>
    </div>
  );
}
