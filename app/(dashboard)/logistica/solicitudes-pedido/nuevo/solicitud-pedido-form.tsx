"use client";

import { useMemo, useState } from "react";
import { useFieldArray, useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SkuCombobox } from "@/components/shared/sku-combobox";
import { CampoModuloSelector } from "@/components/shared/campo-modulo-selector";
import type { CampoCostos } from "@/lib/listas";
import { fechaLocalHoy, fechaLocalEnDias, horaLocalAhora } from "@/lib/utils";
import {
  GERENCIAS_SOLPED,
  TIPOS_NECESIDAD,
  CATEGORIAS_COMPRA,
  areasDeGerenciaSolped,
  skuPermitidoParaAreaSolped,
  type CategoriaCompraCodigo,
  type GerenciaSolpedCodigo,
  type AreaSolpedCodigo,
} from "@/lib/constants/compras";
import { solicitudPedidoSchema, type SolicitudPedidoInput } from "@/lib/validations/compras";
import { crearSolicitudPedidoAction, editarSolicitudPedidoAction } from "@/lib/actions/solicitud-pedido-actions";

type SkuOpcion = {
  id: string;
  codigo: string;
  descripcion: string;
  unidadMedida: string;
  categoria: string;
  subfamilia: string;
};

type ItemInicial = {
  id?: string;
  skuId: string;
  cantidad: number;
  unidadMedida: string;
  centroCosto: string;
  descripcion: string;
  campo: string;
  /** Valorización referencial (ver SolicitudPedidoItem.precioReferencial) -- nunca se envía a la OC. */
  precioReferencial?: number | null;
  /** Ponderado del sistema congelado al crear la línea -- si no es null, el precio referencial queda bloqueado (ver editarSolicitudPedidoAction). */
  precioPonderadoOriginal?: number | null;
};

function itemVacio(centroCostoInicial: string, campoInicial: string) {
  return {
    skuId: "",
    cantidad: 0,
    unidadMedida: "",
    centroCosto: centroCostoInicial,
    descripcion: "",
    campo: campoInicial,
    precioReferencial: undefined as number | null | undefined,
  };
}

function formatUsd(n: number): string {
  return `US$ ${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function SolicitudPedidoForm({
  skus,
  categoriaInicial = "COMPRA",
  areaInicial = "PRODUCCION",
  areaDetalleInicial,
  areaEditable = true,
  centrosCosto,
  camposCostos,
  precioPonderado,
  // Modo edición: solicitudId + valoresIniciales precargan el formulario y
  // el submit llama a editarSolicitudPedidoAction en vez de crear una
  // nueva. itemsNoEliminables son líneas con historial de OC/OS (aunque
  // esté anulada) — el botón de quitar se deshabilita para esas, porque el
  // server las rechazaría igual (ver editarSolicitudPedidoAction).
  solicitudId,
  valoresIniciales,
  itemsNoEliminables,
  advertenciaReinicioAprobacion,
}: {
  skus: SkuOpcion[];
  categoriaInicial?: CategoriaCompraCodigo;
  /** Gerencia (nivel 1 del selector de Área) */
  areaInicial?: GerenciaSolpedCodigo;
  /** Área puntual (nivel 2) dentro de areaInicial — ver AREAS_SOLPED. */
  areaDetalleInicial?: AreaSolpedCodigo;
  areaEditable?: boolean;
  centrosCosto: string[];
  camposCostos: CampoCostos[];
  /** Ponderado GLOBAL (USD) por skuId, ver mapaPrecioPonderadoGlobal en lib/stock-almacen.ts -- solo referencial. */
  precioPonderado: Record<string, number>;
  solicitudId?: string;
  valoresIniciales?: {
    fecha: string;
    hora: string;
    fechaNecesidad: string;
    tipoNecesidad: SolicitudPedidoInput["tipoNecesidad"];
    justificacion: string;
    items: ItemInicial[];
  };
  itemsNoEliminables?: Set<string>;
  /** Esta solicitud ya estaba aprobada: guardar la vuelve a "Borrador" y exige una nueva aprobación completa. */
  advertenciaReinicioAprobacion?: boolean;
}) {
  const router = useRouter();
  const modoEdicion = !!solicitudId && !!valoresIniciales;
  const skuPorId = new Map(skus.map((s) => [s.id, s]));
  const centroCostoInicial = centrosCosto[0] ?? "";
  const campoInicial = camposCostos[0]?.campo ?? "";
  const areaDetalleInicialResuelta: AreaSolpedCodigo =
    areaDetalleInicial ?? areasDeGerenciaSolped(areaInicial)[0]?.valor ?? "COMPRAS";

  const form = useForm<SolicitudPedidoInput>({
    resolver: zodResolver(solicitudPedidoSchema),
    defaultValues: valoresIniciales
      ? {
          categoria: categoriaInicial,
          area: areaInicial,
          areaDetalle: areaDetalleInicialResuelta,
          fecha: valoresIniciales.fecha as unknown as Date,
          hora: valoresIniciales.hora,
          fechaNecesidad: valoresIniciales.fechaNecesidad as unknown as Date,
          tipoNecesidad: valoresIniciales.tipoNecesidad,
          justificacion: valoresIniciales.justificacion,
          items: valoresIniciales.items,
        }
      : {
          categoria: categoriaInicial,
          area: areaInicial,
          areaDetalle: areaDetalleInicialResuelta,
          fecha: fechaLocalHoy() as unknown as Date,
          hora: horaLocalAhora(),
          // Sugerida a una semana vista — el usuario debe hacer clic en el
          // campo (confirmarla o cambiarla) antes de poder guardar, ver
          // fechaNecesidadConfirmada más abajo.
          fechaNecesidad: fechaLocalEnDias(7) as unknown as Date,
          tipoNecesidad: "ESTANDAR",
          justificacion: "",
          items: [itemVacio(centroCostoInicial, campoInicial)],
        },
  });

  const { fields, append, remove } = useFieldArray({ control: form.control, name: "items" });

  // Ponderado original YA CONGELADO de cada línea existente (ver
  // precioPonderadoOriginal en el schema) -- si no es null, el precio
  // referencial de esa línea queda bloqueado sin importar si el ponderado
  // GLOBAL vigente (prop precioPonderado) cambió después, porque el server
  // tampoco lo recalcula (trazabilidad). Una línea nueva (sin id todavía)
  // no tiene entrada acá, así que se evalúa contra el ponderado vigente.
  const ponderadoOriginalPorItemId = useMemo(
    () => new Map(valoresIniciales?.items.filter((i) => i.id).map((i) => [i.id as string, i.precioPonderadoOriginal ?? null])),
    [valoresIniciales]
  );

  // La fecha estimada de necesidad sale precargada a una semana vista, pero
  // no se puede guardar hasta que el usuario haga clic en el campo y
  // confirme esa fecha (o elija otra) — evita que quede sin revisar. Al
  // editar, el valor ya es el real (no una sugerencia), así que no hace
  // falta forzar el reclic.
  const [fechaNecesidadConfirmada, setFechaNecesidadConfirmada] = useState(modoEdicion);

  const gerenciaActual = form.watch("area") as GerenciaSolpedCodigo;
  const areaDetalleActual = form.watch("areaDetalle") as AreaSolpedCodigo;
  const areasDeGerenciaActual = areasDeGerenciaSolped(gerenciaActual);

  // Qué códigos puede elegir esta solicitud según el Área (ver
  // skuPermitidoParaAreaSolped) — solo aplica a Compra; en Servicio el
  // catálogo (uno por subfamilia) ya sale sin restricción.
  const skusDisponibles = useMemo(() => {
    if (categoriaInicial !== "COMPRA") return skus;
    return skus.filter((s) => skuPermitidoParaAreaSolped(s, areaDetalleActual));
  }, [skus, categoriaInicial, areaDetalleActual]);

  async function onSubmit(data: SolicitudPedidoInput) {
    if (!fechaNecesidadConfirmada) {
      form.setError("fechaNecesidad", {
        type: "manual",
        message: "Haz clic en la fecha estimada de necesidad para confirmarla (o elige otra) antes de guardar.",
      });
      return;
    }
    let resultado;
    try {
      resultado =
        modoEdicion && solicitudId ? await editarSolicitudPedidoAction(solicitudId, data) : await crearSolicitudPedidoAction(data);
    } catch (err) {
      console.error("Error al guardar la solicitud de pedido:", err);
      const detalle = err instanceof Error ? err.message : String(err);
      toast.error(`No se pudo guardar: ${detalle}`);
      return;
    }
    if (resultado?.error) {
      toast.error(resultado.error);
      return;
    }
    toast.success(modoEdicion ? "Solicitud actualizada" : "Solicitud registrada");
    if (resultado?.id) {
      if (!modoEdicion) window.open(`/api/pdf/solicitud-pedido/${resultado.id}`, "_blank");
      router.push(`/logistica/solicitudes-pedido/${resultado.id}`);
    } else {
      router.push("/logistica/solicitudes-pedido");
    }
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
      {advertenciaReinicioAprobacion && (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          Esta solicitud ya estaba aprobada. Al guardar los cambios, vuelve a quedar en estado{" "}
          <span className="font-medium">Borrador</span> y debe pasar de nuevo por toda la aprobación.
        </p>
      )}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Datos de la solicitud</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2">
            <Label>Categoría</Label>
            <Select value={categoriaInicial} disabled>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORIAS_COMPRA.map((c) => (
                  <SelectItem key={c.valor} value={c.valor}>
                    {c.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Definida por el botón con el que entraste. Vuelve a la lista para crear la otra categoría.
            </p>
          </div>

          <div className="space-y-2">
            <Label>Gerencia</Label>
            <Controller
              control={form.control}
              name="area"
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={(v) => {
                    field.onChange(v);
                    const primeraArea = areasDeGerenciaSolped(v as GerenciaSolpedCodigo)[0]?.valor;
                    if (primeraArea) form.setValue("areaDetalle", primeraArea);
                  }}
                  disabled={!areaEditable}
                >
                  <SelectTrigger className={!areaEditable ? "cursor-not-allowed bg-muted opacity-70" : undefined}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {GERENCIAS_SOLPED.map((a) => (
                      <SelectItem key={a.valor} value={a.valor}>
                        {a.nombre}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {!areaEditable && (
              <p className="text-xs text-muted-foreground">Fijada según tu área asignada.</p>
            )}
          </div>

          {areasDeGerenciaActual.length > 1 && (
            <div className="space-y-2">
              <Label>Área</Label>
              <Controller
                control={form.control}
                name="areaDetalle"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {areasDeGerenciaActual.map((a) => (
                        <SelectItem key={a.valor} value={a.valor}>
                          {a.nombre}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {form.formState.errors.areaDetalle && (
                <p className="text-sm font-medium text-destructive">{form.formState.errors.areaDetalle.message}</p>
              )}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="fecha">Fecha de pedido</Label>
            <Input
              id="fecha"
              type="date"
              readOnly
              className="cursor-not-allowed bg-muted opacity-70"
              {...form.register("fecha")}
            />
            {form.formState.errors.fecha && (
              <p className="text-sm font-medium text-destructive">{form.formState.errors.fecha.message}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="hora">Hora</Label>
            <Input
              id="hora"
              type="time"
              readOnly
              className="cursor-not-allowed bg-muted opacity-70"
              {...form.register("hora")}
            />
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-amber-700">Reconfirmar fecha</p>
            <Label htmlFor="fechaNecesidad">Fecha estimada de necesidad</Label>
            <Input
              id="fechaNecesidad"
              type="date"
              min={fechaLocalHoy()}
              {...form.register("fechaNecesidad", {
                // El navegador no dispara onChange si el usuario reabre el
                // selector y elige la MISMA fecha ya sugerida (no hay
                // cambio de valor que detectar) — por eso también se
                // confirma con onBlur: alcanza con que haya entrado al
                // campo y salido, haya cambiado la fecha o no.
                onChange: () => {
                  setFechaNecesidadConfirmada(true);
                  form.clearErrors("fechaNecesidad");
                },
                onBlur: () => {
                  setFechaNecesidadConfirmada(true);
                  form.clearErrors("fechaNecesidad");
                },
              })}
            />
            {form.formState.errors.fechaNecesidad && (
              <p className="text-sm font-medium text-destructive">{form.formState.errors.fechaNecesidad.message}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label>Tipo de necesidad</Label>
            <Controller
              control={form.control}
              name="tipoNecesidad"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIPOS_NECESIDAD.map((t) => (
                      <SelectItem key={t.valor} value={t.valor}>
                        {t.nombre}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          <div className="space-y-2 sm:col-span-2 lg:col-span-4">
            <Label htmlFor="justificacion">Especificar Uso (mínimo 15 caracteres)</Label>
            <Textarea id="justificacion" rows={2} {...form.register("justificacion")} />
            {form.formState.errors.justificacion && (
              <p className="text-sm font-medium text-destructive">{form.formState.errors.justificacion.message}</p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-base">Productos</CardTitle>
          <Button type="button" variant="outline" size="sm" onClick={() => append(itemVacio(centroCostoInicial, campoInicial))}>
            <Plus className="mr-2 h-4 w-4" />
            Agregar producto
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-28">Código</TableHead>
                  <TableHead className="min-w-[180px]">Producto</TableHead>
                  {categoriaInicial === "SERVICIO" && (
                    <TableHead className="min-w-[220px]">Descripción del servicio</TableHead>
                  )}
                  <TableHead className="w-28">Cantidad</TableHead>
                  <TableHead className="w-20">U.M.</TableHead>
                  <TableHead className="w-32">Precio ponderado (ref.)</TableHead>
                  <TableHead className="w-32">Valorizado (ref.)</TableHead>
                  <TableHead className="w-44">Centro de costo</TableHead>
                  <TableHead className="w-40">Campo</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {fields.map((field, index) => {
                  const skuIdActual = form.watch(`items.${index}.skuId`);
                  const itemIdActual = form.watch(`items.${index}.id`);
                  const noEliminable = !!itemIdActual && !!itemsNoEliminables?.has(itemIdActual);
                  return (
                    <TableRow key={field.id}>
                      <TableCell className="align-top">
                        <input type="hidden" {...form.register(`items.${index}.id`)} />
                        <Input disabled value={skuPorId.get(skuIdActual ?? "")?.codigo ?? ""} />
                      </TableCell>
                      <TableCell className="align-top">
                        <Controller
                          control={form.control}
                          name={`items.${index}.skuId`}
                          render={({ field: selectField }) => (
                            <SkuCombobox
                              skus={skusDisponibles}
                              value={selectField.value}
                              onSelect={(sku) => {
                                selectField.onChange(sku.id);
                                form.setValue(`items.${index}.unidadMedida`, sku.unidadMedida);
                                form.setValue(`items.${index}.precioReferencial`, precioPonderado[sku.id] ?? undefined);
                              }}
                            />
                          )}
                        />
                        {form.formState.errors.items?.[index]?.skuId && (
                          <p className="mt-1 text-xs font-medium text-destructive">
                            {form.formState.errors.items[index]?.skuId?.message}
                          </p>
                        )}
                      </TableCell>
                      {categoriaInicial === "SERVICIO" && (
                        <TableCell className="align-top">
                          <Textarea
                            rows={2}
                            placeholder="Ej. Cambio de cableado en tablero 3"
                            {...form.register(`items.${index}.descripcion`)}
                          />
                          {form.formState.errors.items?.[index]?.descripcion && (
                            <p className="mt-1 text-xs font-medium text-destructive">
                              {form.formState.errors.items[index]?.descripcion?.message}
                            </p>
                          )}
                        </TableCell>
                      )}
                      <TableCell className="align-top">
                        <Controller
                          control={form.control}
                          name={`items.${index}.cantidad`}
                          render={({ field: cantidadField }) => (
                            <NumberInput value={String(cantidadField.value ?? "")} onChange={cantidadField.onChange} />
                          )}
                        />
                        {form.formState.errors.items?.[index]?.cantidad && (
                          <p className="mt-1 text-xs font-medium text-destructive">
                            {form.formState.errors.items[index]?.cantidad?.message}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="align-top">
                        <Input disabled {...form.register(`items.${index}.unidadMedida`)} />
                      </TableCell>
                      <TableCell className="align-top">
                        <Controller
                          control={form.control}
                          name={`items.${index}.precioReferencial`}
                          render={({ field: precioField }) => {
                            // Bloqueado en cuanto el sistema tiene un
                            // ponderado para este SKU (pedido explícito):
                            // solo se puede escribir a mano cuando no hay
                            // ninguno registrado. Una línea existente usa su
                            // propio original ya congelado (no el ponderado
                            // vigente, que puede haber cambiado desde que se
                            // creó); una línea nueva usa el vigente.
                            const originalCongelado = itemIdActual ? ponderadoOriginalPorItemId.get(itemIdActual) : undefined;
                            const bloqueado =
                              originalCongelado !== undefined
                                ? originalCongelado !== null
                                : precioPonderado[skuIdActual ?? ""] !== undefined;
                            return (
                              <NumberInput
                                value={precioField.value === null || precioField.value === undefined ? "" : String(precioField.value)}
                                onChange={(v) => precioField.onChange(v === "" ? null : v)}
                                placeholder="Sin precio ref."
                                disabled={bloqueado}
                                title={bloqueado ? "Ya hay un precio ponderado del sistema para este producto: no se puede editar." : undefined}
                                className={bloqueado ? "cursor-not-allowed bg-muted opacity-70" : undefined}
                              />
                            );
                          }}
                        />
                        {form.formState.errors.items?.[index]?.precioReferencial && (
                          <p className="mt-1 text-xs font-medium text-destructive">
                            {form.formState.errors.items[index]?.precioReferencial?.message}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="align-top pt-2 text-sm">
                        {(() => {
                          const precio = form.watch(`items.${index}.precioReferencial`);
                          const cantidad = form.watch(`items.${index}.cantidad`);
                          if (precio === null || precio === undefined || precio === ("" as unknown)) {
                            return <span className="text-muted-foreground">Sin precio referencial</span>;
                          }
                          const valorizado = (Number(cantidad) || 0) * Number(precio);
                          return formatUsd(valorizado);
                        })()}
                      </TableCell>
                      <TableCell className="align-top">
                        <Controller
                          control={form.control}
                          name={`items.${index}.centroCosto`}
                          render={({ field: selectField }) => (
                            <Select value={selectField.value} onValueChange={selectField.onChange}>
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {centrosCosto.map((c) => (
                                  <SelectItem key={c} value={c}>
                                    {c}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                        />
                      </TableCell>
                      <TableCell className="align-top">
                        <Controller
                          control={form.control}
                          name={`items.${index}.campo`}
                          render={({ field: selectField }) => (
                            <CampoModuloSelector
                              camposCostos={camposCostos}
                              value={selectField.value}
                              onChange={selectField.onChange}
                            />
                          )}
                        />
                      </TableCell>
                      <TableCell className="align-top">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={fields.length === 1 || noEliminable}
                          title={noEliminable ? "Ya tiene una orden de compra/servicio generada (aunque esté anulada); no se puede quitar." : undefined}
                          onClick={() => remove(index)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          {(() => {
            const itemsActuales = form.watch("items") ?? [];
            const conPrecio = itemsActuales.filter(
              (i) => i.precioReferencial !== null && i.precioReferencial !== undefined && i.precioReferencial !== ("" as unknown)
            );
            const sinPrecio = itemsActuales.length - conPrecio.length;
            const valorizadoTotal = conPrecio.reduce((acc, i) => acc + (Number(i.cantidad) || 0) * Number(i.precioReferencial), 0);
            return (
              <div className="rounded-md border bg-muted/40 p-4 text-sm">
                <p className="mb-2 font-medium">Resumen de solicitud</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <p>
                    Productos solicitados: <span className="font-medium">{itemsActuales.length}</span>
                  </p>
                  <p>
                    Con precio referencial: <span className="font-medium">{conPrecio.length}</span>
                  </p>
                  <p>
                    Sin precio referencial: <span className="font-medium">{sinPrecio}</span>
                  </p>
                  <p>
                    Valorizado referencial: <span className="font-medium">{formatUsd(valorizadoTotal)}</span>
                  </p>
                </div>
                <p className="mt-3 text-xs font-semibold tracking-wide text-amber-700">
                  VALORIZACIÓN REFERENCIAL — NO REPRESENTA EL VALOR DE COMPRA
                </p>
              </div>
            );
          })()}
        </CardContent>
      </Card>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => router.back()}>
          Cancelar
        </Button>
        <Button type="submit" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? "Guardando..." : modoEdicion ? "Guardar cambios" : "Registrar solicitud"}
        </Button>
      </div>
    </form>
  );
}
