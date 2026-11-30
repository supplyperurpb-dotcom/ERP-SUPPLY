/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    // Provocó varios crashes del dev server en este entorno ("Could not
    // find the module ...segment-explorer-node.js#SegmentViewNode" /
    // "__webpack_modules__[moduleId] is not a function"), reproducibles
    // tras varios ciclos de Fast Refresh. Es una herramienta de DevTools,
    // no afecta build de producción ni funcionalidad de la app.
    devtoolSegmentExplorer: false,
    // El límite por defecto de Server Actions es 1 MB — cualquier Server
    // Action que suba un archivo (sustentos de OC/OS y de Gestión de
    // Servicios, hasta 50 MB; guías de remisión y otras evidencias, hasta
    // 10 MB; ver subirArchivo en lib/storage.ts) lo rechaza antes de
    // llegar a nuestra validación propia, mostrando el error genérico de
    // Next en vez de un mensaje claro. Se sube a 55mb para cubrir el
    // máximo (50 MB) con margen.
    serverActions: {
      bodySizeLimit: "55mb",
    },
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
      },
    ],
  },
  webpack: (config, { dev }) => {
    // El caché persistente de webpack en disco (.next/cache/webpack) se
    // corrompió varias veces en este entorno durante `next dev`
    // ("Cannot find module './NNN.js'", manifests desincronizados),
    // tumbando rutas con 500 sin relación con los cambios de código.
    // Desactivarlo en dev cambia recompilar-desde-cero por no volver a
    // caerse — un cambio razonable frente a crashes recurrentes.
    if (dev) {
      config.cache = false;
    }
    return config;
  },
};

export default nextConfig;
