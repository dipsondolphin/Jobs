import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Dexxa Jobs OS",
    short_name: "Dexxa Jobs",
    description: "Verified jobs, transparent salaries and a career passport.",
    start_url: "/",
    display: "standalone",
    background_color: "#0b1220",
    theme_color: "#0b5cff",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
