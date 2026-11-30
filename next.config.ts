import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.DOCKER_BUILD === "1" ? { output: "standalone" } : {}),
  ...(process.env.VERCEL
    ? {
        outputFileTracingIncludes: {
          "/": ["./node_modules/.prisma/client/**"],
          "/api/**": ["./node_modules/.prisma/client/**"],
          "/passport/**": ["./node_modules/.prisma/client/**"],
        },
      }
    : {}),
  serverExternalPackages: ["jspdf"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
