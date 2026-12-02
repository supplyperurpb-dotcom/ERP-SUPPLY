import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Boxes, Split } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { prisma } from "@/lib/db/prisma";
import { formatDate, formatDateTime, formatKg, formatCantidad } from "@/lib/utils";
import { CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET } from "@/lib/constants/pallet";
import { CerrarPalletBoton } from "@/components/shared/cerrar-pallet-boton";
import { cerrarPalletIndustrialAction } from "@/lib/actions/pallet-actions";
import { TarjaIndustrialBoton } from "../tarja-industrial-boton";
import type { EstadoPallet, OrigenPalletIndustrial } from "@prisma/client";

const ORIGEN_LABEL: Record<OrigenPalletIndustrial, string> = {
  DESCARTE_CAMPO: "Descarte Campo",
  DESCARTE_PLANTA: "Descarte Planta",
  SEPARACION: "Separación",
};

const ESTADO_LABEL: Record<EstadoPallet, string> = {
  ABIERTO: "Abierto",
  CERRADO: "Cerrado",
  SEPARADO: "Separada",
};

const ESTADO_VARIANT: Record<EstadoPallet, "success" | "secondary" | "destructive"> = {
  ABIERTO: "secondary",
  CERRADO: "success",
  SEPARADO: "destructive",
};

export default async function DetallePalletIndustrialPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const pallet = await prisma.palletIndustrial.findUnique({
    where: { id },
    include: {
      tarja: { include: { despacho: true } },
      lineas: { select: { variedad: true, tipoProducto: true, fechaCosecha: true, cantidadBandejas: true, pesoNetoKg: true } },
      lineasFruta: {
        select: { variedad: true, cantidadBandejas: true, pesoNetoKg: true, proveedor: { select: { razonSocial: true } } },
      },
      lineasSeparacion: {
        select: { variedad: true, tipoProducto: true, fechaCosecha: true, cantidadBandejas: true, pesoNetoKg: true },
      },
      separacion: { include: { palletOrigen: { select: { id: true, numero: true, estado: true } } } },
      separacionComoOrigen: {
        include: { palletsResultantes: { select: { id: true, numero: true, estado: true, cantidadBandejas: true, pesoNetoKg: true } } },
      },
    },
  });

  if (!pallet) {
    notFound();
  }

  const variedades = Array.from(
    new Set([...pallet.lineas.map((l) => l.variedad), ...pallet.lineasFruta.map((l) => l.variedad), ...pallet.lineasSeparacion.map((l) => l.variedad)])
  ).join(", ");
  const tipoProducto =
    pallet.origen === "DESCARTE_CAMPO" ? "Descarte Campo" : (pallet.lineas[0]?.tipoProducto ?? pallet.lineasSeparacion[0]?.tipoProducto ?? "—");
  const proveedores = Array.from(new Set(pallet.lineasFruta.map((l) => l.proveedor.razonSocial))).join(", ");
  const fechasCosecha = Array.from(
    new Set([...pallet.lineas.map((l) => formatDate(l.fechaCosecha)), ...pallet.lineasSeparacion.map((l) => formatDate(l.fechaCosecha))])
  ).join(", ");

  return (
    <div>
      <Link
        href="/acopio/tarjas-industrial"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Volver a Tarjas Industrial
      </Link>

      <PageHeader
        titulo={`Pallet ${pallet.numero}`}
        descripcion="Detalle del pallet/tarja de descarte industrial: pesaje, estado y trazabilidad de separaciones."
        acciones={
          <div className="flex items-center gap-2">
            <Badge variant={ESTADO_VARIANT[pallet.estado]}>{ESTADO_LABEL[pallet.estado]}</Badge>
            <CerrarPalletBoton palletId={pallet.id} estado={pallet.estado} accion={cerrarPalletIndustrialAction} />
            <TarjaIndustrialBoton palletId={pallet.id} tarjaNumero={pallet.tarja?.numero ?? null} />
            {pallet.estado !== "SEPARADO" && (
              <Button size="sm" asChild>
                <Link href={`/acopio/tarjas-industrial/${pallet.id}/separar`}>
                  <Split className="mr-2 h-4 w-4" />
                  Separar tarja
                </Link>
              </Button>
            )}
          </div>
        }
      />

      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="text-base">Datos del pallet</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <Dato label="Origen" valor={ORIGEN_LABEL[pallet.origen]} />
          <Dato label="Tipo de producto" valor={tipoProducto} />
          <Dato label="Variedad(es)" valor={variedades || "—"} />
          <Dato label="Fecha(s) de cosecha" valor={fechasCosecha || "—"} />
          {proveedores && <Dato label="Proveedor" valor={proveedores} />}
          <Dato label="Bandejas" valor={`${formatCantidad(pallet.cantidadBandejas)} / ${CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET}`} />
          <Dato label="Peso bruto" valor={formatKg(Number(pallet.pesoBrutoTotalKg))} />
          <Dato label="Tara" valor={formatKg(Number(pallet.pesoTaraTotalKg))} />
          <Dato label="Peso Neto Acopio" valor={formatKg(Number(pallet.pesoNetoKg))} />
          <div>
            <p className="text-xs text-muted-foreground">Tarja</p>
            <p className="font-medium">{pallet.tarja?.numero ?? "— (no generada)"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Despacho</p>
            <p className="font-medium">
              {pallet.tarja?.despacho ? <Badge variant="success">{pallet.tarja.despacho.numero}</Badge> : "—"}
            </p>
          </div>
          <Dato label="Fecha de creación" valor={formatDateTime(pallet.createdAt)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Trazabilidad de separaciones</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {pallet.separacion && (
            <div>
              <p className="text-xs text-muted-foreground">Esta tarja nació de separar</p>
              <Link
                href={`/acopio/tarjas-industrial/${pallet.separacion.palletOrigen.id}`}
                className="font-medium text-primary hover:underline"
              >
                {pallet.separacion.palletOrigen.numero}
              </Link>
            </div>
          )}

          {pallet.separacionComoOrigen ? (
            <div>
              <p className="mb-2 text-xs text-muted-foreground">
                Esta tarja fue separada en {pallet.separacionComoOrigen.palletsResultantes.length} tarjas nuevas:
              </p>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nueva tarja</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Bandejas</TableHead>
                    <TableHead>Peso neto</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pallet.separacionComoOrigen.palletsResultantes.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell>
                        <Link href={`/acopio/tarjas-industrial/${p.id}`} className="font-medium text-primary hover:underline">
                          {p.numero}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <Badge variant={ESTADO_VARIANT[p.estado]}>{ESTADO_LABEL[p.estado]}</Badge>
                      </TableCell>
                      <TableCell>{formatCantidad(p.cantidadBandejas)}</TableCell>
                      <TableCell>{formatKg(Number(p.pesoNetoKg))}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            !pallet.separacion && (
              <p className="flex items-center gap-2 text-muted-foreground">
                <Boxes className="h-4 w-4" /> Esta tarja no tiene separaciones registradas.
              </p>
            )
          )}
        </CardContent>
      </Card>
    </div>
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
