import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PrioSuite LTE - Microfinance Management Solution",
    short_name: "PrioSuite LTE",
    description: "Enterprise Microfinance Management and Core Banking Solution",
    start_url: "/",
    scope: "/",
    id: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0891b2",
    orientation: "portrait-primary",
    icons: [
      {
        src: "/PrioSuite_Favicon_Pack/favicon-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/PrioSuite_Favicon_Pack/favicon-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/PrioSuite_Favicon_Pack/favicon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/PrioSuite_Favicon_Pack/favicon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
