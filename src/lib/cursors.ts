import type { Prisma } from "@prisma/client";

function encodeCursor(payload: object): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

export function encodeWorkLogCursor(row: {
  workDate: string;
  recordedAt: Date;
  id: string;
}): string {
  return encodeCursor({
    workDate: row.workDate,
    recordedAt: row.recordedAt.toISOString(),
    id: row.id,
  });
}

export function decodeWorkLogCursor(
  raw: string,
): { workDate: string; recordedAt: Date; id: string } | null {
  try {
    const parsed = JSON.parse(
      Buffer.from(raw, "base64url").toString("utf8"),
    ) as { workDate?: unknown; recordedAt?: unknown; id?: unknown };
    if (
      typeof parsed.workDate !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(parsed.workDate) ||
      typeof parsed.recordedAt !== "string" ||
      typeof parsed.id !== "string" ||
      parsed.id.length === 0
    ) {
      return null;
    }
    const recordedAt = new Date(parsed.recordedAt);
    if (Number.isNaN(recordedAt.getTime())) return null;
    return { workDate: parsed.workDate, recordedAt, id: parsed.id };
  } catch {
    return null;
  }
}

export function buildWorkLogCursorWhere(cursor: {
  workDate: string;
  recordedAt: Date;
  id: string;
}): Prisma.WorkLogWhereInput {
  return {
    OR: [
      { workDate: { lt: cursor.workDate } },
      { AND: [{ workDate: cursor.workDate }, { recordedAt: { lt: cursor.recordedAt } }] },
      {
        AND: [
          { workDate: cursor.workDate },
          { recordedAt: cursor.recordedAt },
          { id: { lt: cursor.id } },
        ],
      },
    ],
  };
}

export function encodeInvoiceCursor(row: { issuedAt: Date; id: string }): string {
  return encodeCursor({
    issuedAt: row.issuedAt.toISOString(),
    id: row.id,
  });
}

export function decodeInvoiceCursor(raw: string): { issuedAt: Date; id: string } | null {
  try {
    const parsed = JSON.parse(
      Buffer.from(raw, "base64url").toString("utf8"),
    ) as { issuedAt?: unknown; id?: unknown };
    if (typeof parsed.issuedAt !== "string" || typeof parsed.id !== "string" || !parsed.id) {
      return null;
    }
    const issuedAt = new Date(parsed.issuedAt);
    if (Number.isNaN(issuedAt.getTime())) return null;
    return { issuedAt, id: parsed.id };
  } catch {
    return null;
  }
}

export function buildInvoiceCursorWhere(cursor: {
  issuedAt: Date;
  id: string;
}): Prisma.InvoiceWhereInput {
  return {
    OR: [
      { issuedAt: { lt: cursor.issuedAt } },
      { AND: [{ issuedAt: cursor.issuedAt }, { id: { lt: cursor.id } }] },
    ],
  };
}
