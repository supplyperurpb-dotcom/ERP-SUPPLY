"use client";

import { useState } from "react";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// Marca de agua dinámica (pedido explícito, 2026-12-18, exclusivo de esta
// vista previa de OC/OS): a diferencia de dibujarMarcaDeAgua
// (lib/pdf/marca-agua.ts, usada por el PDF real de OC/OS y Solped —
// siempre "BORRADOR"/"ANULADA", fija), esta se dibuja encima de la
// imagen ya rasterizada, en el momento en que CADA usuario la ve, con su
// propio nombre y la fecha/hora de esa visita — sirve para trazar de
// quién salió una captura de pantalla de esta vista previa. Se repite en
// mosaico (no un solo texto centrado) para que siga siendo legible aunque
// se recorte la imagen.
function dibujarMarcaDeAguaDinamica(canvas: HTMLCanvasElement, texto: string) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = "#1a1a1a";
  ctx.font = "16px sans-serif";
  ctx.textBaseline = "middle";

  const anguloRad = (-25 * Math.PI) / 180;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(anguloRad);
  ctx.translate(-canvas.width / 2, -canvas.height / 2);

  const anchoTexto = ctx.measureText(texto).width;
  const pasoX = anchoTexto + 80;
  const pasoY = 90;
  // Cubre de sobra el área rotada (más allá de los bordes del canvas) para
  // que no queden huecos sin marca en las esquinas tras la rotación.
  for (let y = -canvas.height; y < canvas.height * 2; y += pasoY) {
    for (let x = -canvas.width; x < canvas.width * 2; x += pasoX) {
      ctx.fillText(texto, x, y);
    }
  }
  ctx.restore();
}

// Vista previa de una OC/OS que todavía NO está aprobada (pedido
// explícito, 2026-12-18): a diferencia de "Descargar PDF" (solo
// disponible ya aprobada, ver el botón condicional en page.tsx), acá el
// PDF nunca llega al navegador como archivo descargable — se pide igual
// a /api/pdf/orden-compra/[id] (que ahora exige sesión, ver ese route.ts),
// pero cada página se rasteriza a PNG con pdfjs-dist DENTRO del
// navegador, se le superpone la marca de agua dinámica de quien la ve, y
// solo se muestra esa imagen: no queda ningún enlace ni botón para
// guardar el PDF en sí.
export function VistaPreviaPdfDialog({
  ordenId,
  numero,
  usuarioNombre,
}: {
  ordenId: string;
  numero: string;
  usuarioNombre: string;
}) {
  const [open, setOpen] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paginas, setPaginas] = useState<string[]>([]);
  const [cargado, setCargado] = useState(false);

  async function handleAbrir() {
    setOpen(true);
    if (cargado) return;
    setCargando(true);
    setError(null);
    try {
      const [pdfjsLib, respuesta] = await Promise.all([import("pdfjs-dist"), fetch(`/api/pdf/orden-compra/${ordenId}`)]);
      if (!respuesta.ok) throw new Error("No se pudo generar la vista previa.");
      pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

      const ahora = new Date();
      const textoMarca = `${usuarioNombre} · ${ahora.toLocaleDateString("es-PE")} ${ahora.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" })}`;

      const bytes = await respuesta.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
      const imagenes: string[] = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const pagina = await pdf.getPage(i);
        const viewport = pagina.getViewport({ scale: 1.5 });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        // pdfjs-dist rechaza pasar canvasContext junto con canvas ("Cannot
        // specify both 'canvasContext' and 'canvas'") — solo canvas alcanza,
        // pdfjs saca su propio contexto 2D internamente.
        await pagina.render({ canvas, viewport }).promise;
        dibujarMarcaDeAguaDinamica(canvas, textoMarca);
        imagenes.push(canvas.toDataURL("image/png"));
      }
      setPaginas(imagenes);
      setCargado(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo generar la vista previa.");
    } finally {
      setCargando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant="outline" onClick={handleAbrir}>
        <Eye className="mr-2 h-4 w-4" />
        Vista previa
      </Button>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Vista previa de {numero}</DialogTitle>
        </DialogHeader>
        {cargando && <p className="text-sm text-muted-foreground">Generando vista previa…</p>}
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="space-y-4" onContextMenu={(e) => e.preventDefault()}>
          {paginas.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element -- imagen rasterizada en el navegador, no un archivo descargable
            <img
              key={i}
              src={src}
              alt={`Página ${i + 1} de ${numero}`}
              className="w-full select-none rounded border"
              draggable={false}
              onContextMenu={(e) => e.preventDefault()}
              onDragStart={(e) => e.preventDefault()}
            />
          ))}
        </div>
        {!cargando && !error && (
          <p className="text-xs normal-case text-muted-foreground">
            Vista previa de solo lectura — el PDF descargable estará disponible cuando la orden quede aprobada.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
