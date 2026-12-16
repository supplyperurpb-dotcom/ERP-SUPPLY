import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { getUsuarioActual } from "@/lib/auth/session";
import { areaRestringidaDelUsuario, idsUsuariosDeArea } from "@/lib/compras";
import { obtenerEntregasProgramadas } from "@/lib/programa-entregas";
import { formatDate } from "@/lib/utils";

// Mismos filtros que /logistica/programa-entregas (fecha tentativa +
// búsqueda): si la pantalla tiene un filtro activo, el Excel exporta solo
// esas filas — nunca recalcula nada aparte, reusa obtenerEntregasProgramadas
// tal cual (ver page.tsx, que arma el link con el mismo searchParams). Mismo
// límite de visibilidad por área también (ver areaRestringidaDelUsuario).
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;

  const usuario = await getUsuarioActual();
  const areaRestringida = usuario ? areaRestringidaDelUsuario(usuario) : null;
  const idsCreadoresPermitidos = areaRestringida ? await idsUsuariosDeArea(areaRestringida) : null;

  const filas = await obtenerEntregasProgramadas({
    desde: sp.get("desde") ?? undefined,
    hasta: sp.get("hasta") ?? undefined,
    busqueda: sp.get("busqueda") ?? undefined,
    idsCreadoresPermitidos,
  });

  type Fila = {
    "Fecha tentativa": string;
    "N.º OC/OS": string;
    Proveedor: string;
    Código: string;
    Producto: string;
    UM: string;
    Cantidad: number;
    Moneda: string;
    "Precio unitario": number;
    Valor: number;
  };

  const datos: Fila[] = filas.map((f) => ({
    "Fecha tentativa": formatDate(f.fechaTentativa),
    "N.º OC/OS": f.numeroOC,
    Proveedor: f.proveedorRazonSocial,
    Código: f.codigo,
    Producto: f.descripcion,
    UM: f.unidadMedida,
    Cantidad: f.cantidad,
    Moneda: f.moneda,
    "Precio unitario": f.precioUnitario,
    Valor: f.valor,
  }));

  const hoja = XLSX.utils.json_to_sheet(datos);
  hoja["!cols"] = [
    { wch: 14 }, // Fecha tentativa
    { wch: 16 }, // N.º OC/OS
    { wch: 30 }, // Proveedor
    { wch: 14 }, // Código
    { wch: 30 }, // Producto
    { wch: 8 }, // UM
    { wch: 12 }, // Cantidad
    { wch: 10 }, // Moneda
    { wch: 14 }, // Precio unitario
    { wch: 14 }, // Valor
  ];

  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, "Programa de entregas");
  const buffer = XLSX.write(libro, { type: "buffer", bookType: "xlsx" }) as Buffer;

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="programa-de-entregas.xlsx"`,
    },
  });
}
