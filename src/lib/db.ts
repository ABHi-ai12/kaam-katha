import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

function ensureSqliteDir(url: string): void {
  if (!url.startsWith("file:")) return;
  const withoutScheme = url.slice("file:".length).split("?")[0];
  if (!withoutScheme || withoutScheme === ":memory:") return;

  let filePath = withoutScheme;
  if (url.startsWith("file://")) {
    try {
      filePath = new URL(url).pathname;
      if (process.platform === "win32" && /^\/[a-zA-Z]:/.test(filePath)) {
        filePath = filePath.slice(1);
      }
    } catch {
      filePath = withoutScheme.replace(/^\/\//, "");
    }
  }

  fs.mkdirSync(path.dirname(path.resolve(process.cwd(), filePath)), {
    recursive: true,
  });
}

function resolveDatabaseUrl(): string {
  if (process.env.DATABASE_URL) {
    ensureSqliteDir(process.env.DATABASE_URL);
    return process.env.DATABASE_URL;
  }
  const dataDir = path.join(process.cwd(), "data");
  fs.mkdirSync(dataDir, { recursive: true });
  return `file:${path.join(dataDir, "kaamkatha.db")}`;
}

const globalForPrisma = globalThis as unknown as {
  prismaClients?: Map<string, PrismaClient>;
  pragmaReady?: Set<string>;
};

const clients = (globalForPrisma.prismaClients ??= new Map());
const pragmaReady = (globalForPrisma.pragmaReady ??= new Set());

export function getPrisma(): PrismaClient {
  const url = resolveDatabaseUrl();
  let client = clients.get(url);
  if (!client) {
    client = new PrismaClient({
      datasources: { db: { url } },
    });
    clients.set(url, client);
  }
  return client;
}

export async function getReadyPrisma(): Promise<PrismaClient> {
  const url = resolveDatabaseUrl();
  const client = getPrisma();
  if (!pragmaReady.has(url)) {
    pragmaReady.add(url);
    await client.$queryRawUnsafe("PRAGMA busy_timeout = 5000;");
    await client.$executeRawUnsafe("PRAGMA foreign_keys = ON;");
  }
  return client;
}

export const prisma = getPrisma();
