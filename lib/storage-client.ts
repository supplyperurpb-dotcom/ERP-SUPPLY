import { createSupabaseBrowserClient } from "@/lib/auth/supabase-client";

const BUCKET = process.env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET ?? "documentos";

// Sube el archivo directamente del navegador a Storage usando una URL
// firmada ya preparada por el servidor (ver crearUrlSubidaFirmada en
// lib/storage.ts) — los bytes del archivo nunca pasan por una Server
// Action, así que no chocan con el límite de payload de la plataforma de
// hosting. Solo debe llamarse desde un componente cliente.
export async function subirArchivoDirecto(ruta: string, token: string, archivo: File): Promise<void> {
  const supabase = createSupabaseBrowserClient();
  const { error } = await supabase.storage.from(BUCKET).uploadToSignedUrl(ruta, token, archivo, {
    contentType: archivo.type || "application/octet-stream",
  });
  if (error) throw new Error(`No se pudo subir el archivo: ${error.message}`);
}
