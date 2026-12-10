"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { FileDown, CheckCircle2, Save } from "lucide-react";
import { toast } from "sonner";
import type { EstadoDespacho } from "@prisma/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatKg, formatCantidad } from "@/lib/utils";
import {
  subirGuiaRemisionDespachoIndustrialAction,
  culminarDespachoIndustrialAction,
  actualizarPesosVentaDespachoIndustrialAction,
} from "@/lib/actions/despacho-industrial-actions";

type DespachoResumen = {
  id: string;
  numero: string;
  placaCamion: string;
  conductor: string;
  estado: EstadoDespacho;
  numeroGuiaRemision: string | null;
  guiaRemisionArchivo: string | null;
  registradoPor: string;
};
type TarjaFila = {
  id: string;
  descripcion: string;
  variedad: string;
  cantidadBandejasPallet: number;
  pesoNetoIngresoKg: number;
  cantidadBandejasVenta: number | null;
  pesoBrutoVentaKg: number | null;
  pesoNetoVentaKg: number | null;
};

const TODAS_LAS_VARIEDADES = "TODAS";

function formatPorcentaje(n: number) {
  return `${n.toLocaleString("es-PE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

export function PackingListIndustrialAcopioView({
  despacho,
  tarjas,
  pesoNetoIngresoTotalKg,
  pesoNetoVentaTotalKg,
  pesoTaraBandejaBlancaKg,
}: {
  despacho: DespachoResumen;
  tarjas: TarjaFila[];
  pesoNetoIngresoTotalKg: number;
  pesoNetoVentaTotalKg: number;
  pesoTaraBandejaBlancaKg: number;
}) {
  const router = useRouter();
  const culminado = despacho.estado === "CULMINADO";
  const [numeroGuiaRemision, setNumeroGuiaRemision] = useState(despacho.numeroGuiaRemision ?? "");
  const [archivoFile, setArchivoFile] = useState<File | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [culminando, setCulminando] = useState(false);
  const [guardandoVenta, setGuardandoVenta] = useState(false);
  const [variedadFiltro, setVariedadFiltro] = useState(TODAS_LAS_VARIEDADES);
  const variedadesDisponibles = useMemo(
    () => [...new Set(tarjas.map((t) => t.variedad))].sort((a, b) => a.localeCompare(b)),
    [tarjas]
  );
  const [filas, setFilas] = useState(
    tarjas.map((t) => ({
      id: t.id,
      cantidadBandejasVenta: t.cantidadBandejasVenta !== null ? String(t.cantidadBandejasVenta) : "",
      pesoBrutoVentaKg: t.pesoBrutoVentaKg !== null ? String(t.pesoBrutoVentaKg) : "",
    }))
  );

  const filasConCalculo = useMemo(
    () =>
      filas.map((f, i) => {
        const cantidad = Number(f.cantidadBandejasVenta) || 0;
        const bruto = Number(f.pesoBrutoVentaKg) || 0;
        const hayDatos = f.cantidadBandejasVenta.trim() !== "" && f.pesoBrutoVentaKg.trim() !== "";
        const pesoNetoVentaKg = hayDatos ? bruto - cantidad * pesoTaraBandejaBlancaKg : null;
        return { ...tarjas[i], ...f, pesoNetoVentaKg };
      }),
    [filas, tarjas, pesoTaraBandejaBlancaKg]
  );

  const filasFiltradas = useMemo(
    () =>
      variedadFiltro === TODAS_LAS_VARIEDADES ? filasConCalculo : filasConCalculo.filter((f) => f.variedad === variedadFiltro),
    [filasConCalculo, variedadFiltro]
  );

  const totalBandejasFiltro = filasFiltradas.reduce((acc, f) => acc + f.cantidadBandejasPallet, 0);
  const totalVenta = filasFiltradas.reduce((acc, f) => acc + (f.pesoNetoVentaKg ?? 0), 0);
  const totalIngreso =
    variedadFiltro === TODAS_LAS_VARIEDADES
      ? pesoNetoIngresoTotalKg
      : filasFiltradas.reduce((acc, f) => acc + f.pesoNetoIngresoKg, 0);
  const diferencia = totalVenta - totalIngreso;
  const porcentajeDiferencia = totalVenta > 0 ? (diferencia / totalVenta) * 100 : 0;

  function actualizarFila(id: string, campo: "cantidadBandejasVenta" | "pesoBrutoVentaKg", valor: string) {
    setFilas((prev) => prev.map((f) => (f.id === id ? { ...f, [campo]: valor } : f)));
  }

  async function handleGuardarVenta() {
    setGuardandoVenta(true);
    try {
      const resultado = await actualizarPesosVentaDespachoIndustrialAction(
        despacho.id,
        filasConCalculo.map((f) => ({
          tarjaId: f.id,
          cantidadBandejasVenta: Number(f.cantidadBandejasVenta) || 0,
          pesoBrutoVentaKg: Number(f.pesoBrutoVentaKg) || 0,
        }))
      );
      if (resultado?.error) {
        toast.error(resultado.error);
        return;
      }
      toast.success("Pesos de venta guardados");
      router.refresh();
    } finally {
      setGuardandoVenta(false);
    }
  }

  async function handleCulminar() {
    if (!numeroGuiaRemision.trim()) {
      toast.error("El número de guía de remisión es obligatorio para culminar el proceso");
      return;
    }
    if (!archivoFile && !despacho.guiaRemisionArchivo) {
      toast.error("Adjunta la guía de remisión (foto o PDF) para culminar el proceso");
      return;
    }

    let guiaRemisionArchivo = despacho.guiaRemisionArchivo ?? "";
    if (archivoFile) {
      setSubiendo(true);
      try {
        const fd = new FormData();
        fd.set("archivo", archivoFile);
        const resultado = await subirGuiaRemisionDespachoIndustrialAction(fd);
        if (resultado.error || !resultado.path) {
          toast.error(resultado.error ?? "No se pudo subir la guía de remisión");
          return;
        }
        guiaRemisionArchivo = resultado.path;
      } finally {
        setSubiendo(false);
      }
    }

    setCulminando(true);
    try {
      const resultado = await culminarDespachoIndustrialAction(despacho.id, {
        numeroGuiaRemision: numeroGuiaRemision.trim(),
        guiaRemisionArchivo,
      });
      if (resultado?.error) {
        toast.error(resultado.error);
        return;
      }
      toast.success("Proceso culminado");
      router.refresh();
    } finally {
      setCulminando(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-base">Datos del despacho</CardTitle>
          <Badge variant={culminado ? "success" : "secondary"}>{culminado ? "Culminado" : "Borrador"}</Badge>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">Código</p>
            <p className="font-medium">{despacho.numero}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Placa del camión</p>
            <p className="font-medium">{despacho.placaCamion}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Conductor</p>
            <p className="font-medium">{despacho.conductor}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">N.º de tarjas</p>
            <p className="font-medium">{tarjas.length}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Registrado por</p>
            <p className="font-medium">{despacho.registradoPor}</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle className="text-base">Tarjas Industrial incluidas</CardTitle>
          <div className="flex items-center gap-2">
            <Select value={variedadFiltro} onValueChange={setVariedadFiltro}>
              <SelectTrigger className="w-48">
                <SelectValue placeholder="Variedad" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={TODAS_LAS_VARIEDADES}>Todas las variedades</SelectItem>
                {variedadesDisponibles.map((v) => (
                  <SelectItem key={v} value={v}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!culminado && (
              <Button size="sm" onClick={handleGuardarVenta} disabled={guardandoVenta}>
                <Save className="mr-2 h-4 w-4" />
                {guardandoVenta ? "Guardando..." : "Guardar pesos de venta"}
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Descripción</TableHead>
                  <TableHead>UM</TableHead>
                  <TableHead className="text-right">Peso neto ingreso</TableHead>
                  <TableHead className="w-28">Cant. Bandejas</TableHead>
                  <TableHead className="w-32">Peso Bruto</TableHead>
                  <TableHead className="text-right">Peso neto venta</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filasFiltradas.map((f) => (
                  <TableRow key={f.id}>
                    <TableCell className="font-medium">{f.descripcion}</TableCell>
                    <TableCell>KG</TableCell>
                    <TableCell className="text-right">{formatKg(f.pesoNetoIngresoKg)}</TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        min="0"
                        value={f.cantidadBandejasVenta}
                        disabled={culminado}
                        onChange={(e) => actualizarFila(f.id, "cantidadBandejasVenta", e.target.value)}
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        min="0"
                        step="0.001"
                        value={f.pesoBrutoVentaKg}
                        disabled={culminado}
                        onChange={(e) => actualizarFila(f.id, "pesoBrutoVentaKg", e.target.value)}
                      />
                    </TableCell>
                    <TableCell className="text-right">{f.pesoNetoVentaKg !== null ? formatKg(f.pesoNetoVentaKg) : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="mt-4 flex flex-wrap justify-end gap-6 border-t pt-4 text-sm">
            <p>
              Total bandejas: <span className="font-medium">{formatCantidad(totalBandejasFiltro)}</span>
            </p>
            <p className="text-base">
              Peso neto ingreso: <span className="font-semibold text-primary">{formatKg(totalIngreso)}</span>
            </p>
            <p className="text-base">
              Peso neto venta: <span className="font-semibold text-primary">{formatKg(totalVenta)}</span>
            </p>
            <p className="text-base">
              Diferencia (venta − ingreso):{" "}
              <span className={`font-semibold ${diferencia < 0 ? "text-destructive" : "text-primary"}`}>
                {formatKg(diferencia)}
              </span>
            </p>
            <p className="text-base">
              % diferencia:{" "}
              <span className={`font-semibold ${diferencia < 0 ? "text-destructive" : "text-primary"}`}>
                {formatPorcentaje(porcentajeDiferencia)}
              </span>
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Guía de remisión</CardTitle>
          <p className="text-sm text-muted-foreground">
            {culminado
              ? "Proceso culminado: la guía de remisión ya no se puede modificar."
              : "Obligatoria para Culminar proceso. Mientras falte, el Packing List sigue en Borrador."}
          </p>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="numeroGuiaRemision">N.º de guía de remisión</Label>
            <Input
              id="numeroGuiaRemision"
              value={numeroGuiaRemision}
              onChange={(e) => setNumeroGuiaRemision(e.target.value)}
              disabled={culminado}
              className={culminado ? "cursor-not-allowed bg-muted opacity-70" : undefined}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="archivoGuia">Guía de remisión (foto o PDF)</Label>
            <div className="flex items-center gap-3">
              {despacho.guiaRemisionArchivo && (
                <a
                  href={`/api/despachos-industrial/${despacho.id}/guia`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-primary underline underline-offset-2"
                >
                  Ver archivo
                </a>
              )}
              {!culminado && (
                <Input
                  id="archivoGuia"
                  type="file"
                  accept="application/pdf,image/*"
                  onChange={(e) => setArchivoFile(e.target.files?.[0] ?? null)}
                />
              )}
            </div>
            {archivoFile && <p className="text-xs text-muted-foreground">Seleccionado: {archivoFile.name}</p>}
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" asChild>
          <a href={`/api/pdf/packing-list-industrial-acopio/${despacho.id}`} target="_blank" rel="noopener noreferrer">
            <FileDown className="mr-2 h-4 w-4" />
            Generar Packing List Industrial Acopio
          </a>
        </Button>
        {!culminado && (
          <Button onClick={handleCulminar} disabled={subiendo || culminando}>
            <CheckCircle2 className="mr-2 h-4 w-4" />
            {subiendo ? "Subiendo archivo..." : culminando ? "Culminando..." : "Culminar proceso"}
          </Button>
        )}
      </div>
    </div>
  );
}
