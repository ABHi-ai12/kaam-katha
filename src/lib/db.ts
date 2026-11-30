import fs from "node:fs";
import os from "node:os";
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
  const baseDir =
    process.env.DATA_DIR ||
    (process.env.VERCEL
      ? path.join(os.tmpdir(), "kaamkatha")
      : path.join(process.cwd(), "data"));
  fs.mkdirSync(baseDir, { recursive: true });
  return `file:${path.join(baseDir, "kaamkatha.db")}`;
}

// Idempotent DDL for managed SQLite hosts (e.g. DATA_DIR with Litestream bookkeeping tables),
// avoiding destructive `prisma db push` diffs while preserving `_litestream_*` tables.
const SQLITE_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS "workers" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "full_name" TEXT NOT NULL,
    "phone" TEXT,
    "primary_trade" TEXT NOT NULL,
    "city" TEXT,
    "upi_id" TEXT,
    "public_slug" TEXT NOT NULL,
    "public_enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "employers" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worker_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "default_site" TEXT,
    CONSTRAINT "employers_worker_id_fkey" FOREIGN KEY ("worker_id") REFERENCES "workers" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "invoices" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worker_id" TEXT NOT NULL,
    "employer_id" TEXT NOT NULL,
    "invoice_number" TEXT NOT NULL,
    "total_amount" INTEGER NOT NULL,
    "paid_amount" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'unpaid',
    "reminder_text" TEXT,
    "dispute_note" TEXT,
    "issued_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "invoices_worker_id_fkey" FOREIGN KEY ("worker_id") REFERENCES "workers" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "invoices_employer_id_fkey" FOREIGN KEY ("employer_id") REFERENCES "employers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "work_logs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worker_id" TEXT NOT NULL,
    "employer_id" TEXT,
    "invoice_id" TEXT,
    "work_date" TEXT NOT NULL,
    "task_summary" TEXT NOT NULL,
    "skills_json" TEXT NOT NULL DEFAULT '[]',
    "hours_worked" REAL NOT NULL DEFAULT 0,
    "location" TEXT,
    "wage_agreed" INTEGER NOT NULL,
    "amount_received" INTEGER NOT NULL DEFAULT 0,
    "advance_amount" INTEGER NOT NULL DEFAULT 0,
    "material_cost" INTEGER NOT NULL DEFAULT 0,
    "materials_note" TEXT,
    "deduct_material" BOOLEAN NOT NULL DEFAULT false,
    "raw_transcript" TEXT NOT NULL,
    "recorded_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "work_logs_worker_id_fkey" FOREIGN KEY ("worker_id") REFERENCES "workers" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "work_logs_employer_id_fkey" FOREIGN KEY ("employer_id") REFERENCES "employers" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "work_logs_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices" ("id") ON DELETE SET NULL ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "attachments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "work_log_id" TEXT,
    "invoice_id" TEXT,
    "file_url" TEXT NOT NULL,
    "caption" TEXT,
    "uploaded_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "attachments_work_log_id_fkey" FOREIGN KEY ("work_log_id") REFERENCES "work_logs" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "attachments_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "workers_public_slug_key" ON "workers"("public_slug")`,
  `CREATE INDEX IF NOT EXISTS "employers_worker_id_idx" ON "employers"("worker_id")`,
  `CREATE INDEX IF NOT EXISTS "work_logs_worker_id_work_date_recorded_at_id_idx" ON "work_logs"("worker_id", "work_date" DESC, "recorded_at" DESC, "id" DESC)`,
  `CREATE INDEX IF NOT EXISTS "work_logs_employer_id_idx" ON "work_logs"("employer_id")`,
  `CREATE INDEX IF NOT EXISTS "work_logs_invoice_id_idx" ON "work_logs"("invoice_id")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "invoices_invoice_number_key" ON "invoices"("invoice_number")`,
  `CREATE INDEX IF NOT EXISTS "invoices_worker_id_status_issued_at_id_idx" ON "invoices"("worker_id", "status", "issued_at" DESC, "id" DESC)`,
  `CREATE INDEX IF NOT EXISTS "invoices_employer_id_idx" ON "invoices"("employer_id")`,
  `CREATE INDEX IF NOT EXISTS "attachments_work_log_id_idx" ON "attachments"("work_log_id")`,
  `CREATE INDEX IF NOT EXISTS "attachments_invoice_id_idx" ON "attachments"("invoice_id")`,
];

const globalForPrisma = globalThis as unknown as {
  prismaClients?: Map<string, PrismaClient>;
  readyPromises?: Map<string, Promise<void>>;
};

const clients = (globalForPrisma.prismaClients ??= new Map());
const readyPromises = (globalForPrisma.readyPromises ??= new Map());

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
  let pending = readyPromises.get(url);
  if (!pending) {
    pending = (async () => {
      await client.$queryRawUnsafe("PRAGMA busy_timeout = 5000;");
      await client.$executeRawUnsafe("PRAGMA foreign_keys = ON;");
      for (const stmt of SQLITE_SCHEMA_STATEMENTS) {
        await client.$executeRawUnsafe(stmt);
      }
    })().catch((err) => {
      readyPromises.delete(url);
      throw err;
    });
    readyPromises.set(url, pending);
  }
  await pending;
  return client;
}

export const prisma = getPrisma();
