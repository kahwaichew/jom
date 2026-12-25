import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Jom: plan to go, go as planned",
    short_name: "Jom",
    description: "Turn saved posts and a few preferences into a day-by-day trip.",
    id: "/",
    start_url: "/trips",
    scope: "/",
    // Android and desktop: a link opened into the installed app reuses its window (invites, shared plans).
    launch_handler: { client_mode: ["navigate-existing", "auto"] },
    display: "standalone",
    orientation: "portrait",
    lang: "en",
    categories: ["travel", "lifestyle"],
    // Android draws the launch screen from these: the lime icon on lime.
    background_color: "#C6F432",
    theme_color: "#C6F432",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Plan a trip", short_name: "New trip", url: "/trips/new", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "Saved places", short_name: "Saved", url: "/saved", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
    ],
    // Android: share a RedNote or Instagram link straight into Jom.
    share_target: {
      action: "/add",
      method: "GET",
      params: { title: "title", text: "text", url: "url" },
    },
  } as MetadataRoute.Manifest;
}
