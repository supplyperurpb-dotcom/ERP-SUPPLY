"use client";

import { useEffect, useRef, useState } from "react";
import { CONFIG_EFECTO_NIEVE } from "@/lib/efecto-nieve-config";

// Nieve navideña decorativa, montada una sola vez en el layout raíz (igual que
// PwaBanners) para que aparezca en toda la plataforma sin tocar cada módulo.
// pointer-events: none y sin estado de negocio — es puro adorno, nunca debe
// poder bloquear un clic ni romper una pantalla si algo saliera mal.
//
// Capas: por debajo del menú móvil y de diálogos/menús/popovers (z-40/z-50 —
// ver components/ui/dialog.tsx, dropdown-menu.tsx, select.tsx, popover.tsx,
// components/shared/dashboard-shell.tsx), para que esos siempre queden encima.
//
// Rendimiento: el gradiente + halo + borde de cada copo se dibuja UNA sola vez
// por combinación (capa de profundidad x color x tamaño) en un canvas
// "sprite" fuera de pantalla; cada frame solo se mueve y se pega esa imagen
// (drawImage) — nada de gradientes/sombras/blur recalculados por copo y por
// frame, que era lo que colgaba la pestaña con el diseño anterior.

type Copo = {
  x: number;
  y: number;
  velocidadY: number;
  derivaAmplitud: number;
  derivaFrecuencia: number;
  fase: number;
  opacidad: number;
  sprite: HTMLCanvasElement;
  radioSprite: number;
};

function fechaEnTemporada(ahora: Date): boolean {
  if (!CONFIG_EFECTO_NIEVE.activo) return false;
  const inicio = new Date(`${CONFIG_EFECTO_NIEVE.fechaInicio}T00:00:00`);
  const fin = new Date(`${CONFIG_EFECTO_NIEVE.fechaFin}T23:59:59`);
  return ahora >= inicio && ahora <= fin;
}

// Bordes/halo con suficiente saturación para leerse sobre blanco/gris claro (el
// fondo de casi todos los módulos) y sobre el navy del sidebar a la vez.
const PALETA_BORDES = ["#AFDDF5", "#8FCBEE", "#9FB4CC"] as const;

function hexARgba(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

// 3 capas de profundidad: lejos (chicos, tenues, algo difuminados), media y
// cerca (grandes, más presentes, con más halo) — igual que en la referencia.
// La caída es notoriamente lenta/flotante, pero no tan lenta como para parecer
// congelada (ver velocidadY).
const CAPAS_PROFUNDIDAD = [
  { radios: [2, 2.5, 3], opacidad: [0.4, 0.6] as const, velocidadY: [0.35, 0.6] as const, halo: 3, desenfoque: 1 },
  { radios: [3.5, 4, 4.5], opacidad: [0.6, 0.8] as const, velocidadY: [0.6, 0.95] as const, halo: 5, desenfoque: 0 },
  { radios: [5, 5.75, 6.5], opacidad: [0.75, 0.95] as const, velocidadY: [0.9, 1.3] as const, halo: 7, desenfoque: 0 },
] as const;

// Sprite = el círculo (gradiente blanco -> borde de color + halo + contorno
// fino) dibujado una sola vez; se reutiliza para todos los copos de esa misma
// combinación capa/color/tamaño.
function crearSprite(radio: number, colorBorde: string, halo: number, desenfoque: number): HTMLCanvasElement {
  const relleno = Math.ceil(halo + desenfoque * 3 + 2);
  const tam = Math.ceil((radio + relleno) * 2);
  const off = document.createElement("canvas");
  off.width = tam;
  off.height = tam;
  const octx = off.getContext("2d")!;
  const cx = tam / 2;
  const cy = tam / 2;

  if (desenfoque > 0) octx.filter = `blur(${desenfoque}px)`;

  const gradiente = octx.createRadialGradient(cx, cy, 0, cx, cy, radio);
  gradiente.addColorStop(0, "rgba(255,255,255,0.95)");
  gradiente.addColorStop(0.6, "rgba(255,255,255,0.5)");
  gradiente.addColorStop(1, hexARgba(colorBorde, 0.18));

  octx.shadowColor = hexARgba(colorBorde, 0.55);
  octx.shadowBlur = halo;
  octx.fillStyle = gradiente;
  octx.beginPath();
  octx.arc(cx, cy, radio, 0, Math.PI * 2);
  octx.fill();

  octx.filter = "none";
  octx.shadowBlur = 0;
  octx.lineWidth = Math.max(0.6, radio * 0.1);
  octx.strokeStyle = hexARgba(colorBorde, 0.65);
  octx.stroke();

  return off;
}

function construirSprites(): HTMLCanvasElement[][][] {
  // [capa][radioIndice][colorIndice]
  return CAPAS_PROFUNDIDAD.map((capa) =>
    capa.radios.map((radio) => PALETA_BORDES.map((color) => crearSprite(radio, color, capa.halo, capa.desenfoque)))
  );
}

function crearCopo(
  ancho: number,
  alto: number,
  alAzarEnY: boolean,
  sprites: HTMLCanvasElement[][][]
): Copo {
  const capaIdx = Math.floor(Math.random() * CAPAS_PROFUNDIDAD.length);
  const capa = CAPAS_PROFUNDIDAD[capaIdx];
  const radioIdx = Math.floor(Math.random() * capa.radios.length);
  const colorIdx = Math.floor(Math.random() * PALETA_BORDES.length);
  const sprite = sprites[capaIdx][radioIdx][colorIdx];
  const radioSprite = sprite.width / 2;
  const [opMin, opMax] = capa.opacidad;
  const [vMin, vMax] = capa.velocidadY;

  return {
    x: Math.random() * ancho,
    y: alAzarEnY ? Math.random() * alto : -radioSprite,
    velocidadY: vMin + Math.random() * (vMax - vMin),
    // Vaivén horizontal lento y suave, nunca mecánico.
    derivaAmplitud: 0.3 + Math.random() * 0.6,
    derivaFrecuencia: 0.004 + Math.random() * 0.006,
    fase: Math.random() * Math.PI * 2,
    opacidad: opMin + Math.random() * (opMax - opMin),
    sprite,
    radioSprite,
  };
}

export function SnowfallEffect() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Se decide recién en el cliente (fecha + prefers-reduced-motion) para que el
  // primer render coincida en servidor y cliente y no haya warnings de hidratación.
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!fechaEnTemporada(new Date())) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setVisible(true);
  }, []);

  useEffect(() => {
    if (!visible) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const sprites = construirSprites();

    let ancho = window.innerWidth;
    let alto = window.innerHeight;
    let copos: Copo[] = [];
    let animacionId = 0;
    let activa = !document.hidden;

    function dimensionar() {
      ancho = window.innerWidth;
      alto = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas!.width = ancho * dpr;
      canvas!.height = alto * dpr;
      canvas!.style.width = `${ancho}px`;
      canvas!.style.height = `${alto}px`;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Copos más grandes -> cantidad moderada para no saturar la pantalla;
      // menos aún en celular.
      const cantidad = Math.min(55, Math.max(20, Math.round((ancho * alto) / 24000)));
      copos = Array.from({ length: cantidad }, () => crearCopo(ancho, alto, true, sprites));
    }

    function dibujar() {
      ctx!.clearRect(0, 0, ancho, alto);
      for (const copo of copos) {
        copo.y += copo.velocidadY;
        // Vaivén horizontal lento (seno), cada copo con su propia fase/frecuencia.
        copo.x += Math.sin(copo.y * copo.derivaFrecuencia + copo.fase) * copo.derivaAmplitud * 0.05;

        if (copo.y - copo.radioSprite > alto) Object.assign(copo, crearCopo(ancho, alto, false, sprites));
        if (copo.x > ancho + copo.radioSprite) copo.x = -copo.radioSprite;
        else if (copo.x < -copo.radioSprite) copo.x = ancho + copo.radioSprite;

        ctx!.globalAlpha = copo.opacidad;
        ctx!.drawImage(copo.sprite, copo.x - copo.radioSprite, copo.y - copo.radioSprite);
      }
      ctx!.globalAlpha = 1;
      if (activa) animacionId = requestAnimationFrame(dibujar);
    }

    function alCambiarVisibilidad() {
      activa = !document.hidden;
      if (activa) animacionId = requestAnimationFrame(dibujar);
      else cancelAnimationFrame(animacionId);
    }

    let temporizadorResize: ReturnType<typeof setTimeout>;
    function alRedimensionar() {
      clearTimeout(temporizadorResize);
      temporizadorResize = setTimeout(dimensionar, 150);
    }

    dimensionar();
    animacionId = requestAnimationFrame(dibujar);
    window.addEventListener("resize", alRedimensionar);
    document.addEventListener("visibilitychange", alCambiarVisibilidad);

    return () => {
      cancelAnimationFrame(animacionId);
      clearTimeout(temporizadorResize);
      window.removeEventListener("resize", alRedimensionar);
      document.removeEventListener("visibilitychange", alCambiarVisibilidad);
    };
  }, [visible]);

  if (!visible) return null;

  return <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-30" />;
}
