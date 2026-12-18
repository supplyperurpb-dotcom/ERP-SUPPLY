"use client";

import { useState } from "react";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// Vista previa de una OC/OS que todavía NO está aprobada (pedido
// explícito, 2026-12-18): a diferencia de "Descargar PDF" (solo
// disponible ya aprobada, ver el botón condicional en page.tsx), acá el
// PDF nunca llega al navegador como archivo descargable — se pide igual
// a /api/pdf/orden-compra/[id], pero cada página se rasteriza a PNG con
// pdfjs-dist DENTRO del navegador y solo se muestra esa imagen: no queda
// ningún enlace ni botón para guardar el PDF en sí, solo la imagen de
// cómo se verá.
export function VistaPreviaPdfDialog({ ordenId, numero }: { ordenId: string; numero: string }) {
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

      const bytes = await respuesta.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
      const imagenes: string[] = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const pagina = await pdf.getPage(i);
        const viewport = pagina.getViewport({ scale: 1.5 });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const contexto = canvas.getContext("2d");
        if (!contexto) continue;
        await pagina.render({ canvasContext: contexto, viewport, canvas }).promise;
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
        <div className="space-y-4">
          {paginas.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element -- imagen rasterizada en el navegador, no un archivo descargable
            <img key={i} src={src} alt={`Página ${i + 1} de ${numero}`} className="w-full select-none rounded border" />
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
