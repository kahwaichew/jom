import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Jom: plan to go, go as planned",
    short_name: "Jom",
    description: "Turn saved posts and a few preferences into a day-by-day trip.",
    start_url: "/trips",
    display: "standalone",
    background_color: "#C6F432",
    theme_color: "#C6F432",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Android: share a RedNote or Instagram link straight into Jom.
    share_target: {
      action: "/add",
      method: "GET",
      params: { title: "title", text: "text", url: "url" },
    },
  } as MetadataRoute.Manifest;
}
