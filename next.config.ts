import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["jspdf"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
