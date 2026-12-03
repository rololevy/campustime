import type { MetadataRoute } from "next";

import { siteConfig } from "@/config/site";

/**
 * Manifiesto de la app instalable (PWA). Sin service worker: hoy no hace falta
 * para instalarla y evita servir páginas viejas en caché. Las notificaciones
 * push (Fase 6) lo van a sumar.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/inicio",
    name: siteConfig.name,
    short_name: siteConfig.name,
    description: siteConfig.description,
    lang: "es-AR",
    dir: "ltr",
    start_url: "/inicio",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#ffffff",
    theme_color: "#4338ca",
    categories: ["education", "social"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Buscar quién te enseñe", short_name: "Buscar", url: "/buscar" },
      { name: "Tus sesiones", short_name: "Sesiones", url: "/sesiones" },
      { name: "Mensajes", url: "/mensajes" },
    ],
  };
}
