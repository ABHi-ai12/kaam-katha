import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "KaamKatha: Work Passport and Payment Ledger",
    short_name: "KaamKatha",
    description: "Har Kaam Ka Hisaab, Ab Awaaz Ke Saath",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f4ec",
    theme_color: "#1b7a53",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
