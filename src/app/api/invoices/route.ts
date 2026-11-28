import crypto from "node:crypto";
import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/bootstrap";
import {
  buildInvoiceCursorWhere,
  decodeInvoiceCursor,
  encodeInvoiceCursor,
} from "@/lib/cursors";
import { getReadyPrisma } from "@/lib/db";
import { toEmployerDto, toInvoiceDto, toWorkLogDto } from "@/lib/dto";
import { computePendingAmount, getTodayIST } from "@/lib/money";
import { createInvoiceSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

class InvoiceApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function GET(request: Request) {
  await ensureSeeded();
  const prisma = await getReadyPrisma();

  const url = new URL(request.url);
  const workerId = url.searchParams.get("workerId")?.trim();
  if (!workerId) {
    return NextResponse.json({ error: "workerId is required." }, { status: 400 });
  }

  const statusParam = url.searchParams.get("status")?.trim() || "all";
  const employerId = url.searchParams.get("employerId")?.trim() || "";
  const q = url.searchParams.get("q")?.trim() || "";
  const includeUnbilled =
    url.searchParams.get("includeUnbilled") === "true" ||
    url.searchParams.get("includeUnbilled") === "1";
  const cursorRaw = url.searchParams.get("cursor")?.trim() || "";
  const limitParam = Number.parseInt(url.searchParams.get("limit") || "20", 10);
  const limit = Number.isFinite(limitParam) ? Math.min(50, Math.max(1, limitParam)) : 20;

  const andClauses: Prisma.InvoiceWhereInput[] = [{ workerId }];
  if (statusParam && statusParam !== "all") {
    if (!["unpaid", "partial", "paid", "disputed"].includes(statusParam)) {
      return NextResponse.json({ error: "Invalid invoice status filter." }, { status: 400 });
    }
    andClauses.push({ status: statusParam });
  }
  if (employerId) {
    andClauses.push({ employerId });
  }
  if (q) {
    andClauses.push({
      OR: [
        { invoiceNumber: { contains: q } },
        { disputeNote: { contains: q } },
        { reminderText: { contains: q } },
        { employer: { name: { contains: q } } },
      ],
    });
  }

  if (cursorRaw) {
    const cursor = decodeInvoiceCursor(cursorRaw);
    if (!cursor) {
      return NextResponse.json({ error: "Invalid pagination cursor." }, { status: 400 });
    }
    andClauses.push(buildInvoiceCursorWhere(cursor));
  }

  const rowsPlusOne = await prisma.invoice.findMany({
    where: { AND: andClauses },
    include: {
      employer: true,
      workLogs: {
        orderBy: [{ workDate: "desc" }, { recordedAt: "desc" }],
      },
      attachments: true,
    },
    orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
    take: limit + 1,
  });

  const hasMore = rowsPlusOne.length > limit;
  const pageRows = hasMore ? rowsPlusOne.slice(0, limit) : rowsPlusOne;
  const nextCursor =
    hasMore && pageRows.length > 0 ? encodeInvoiceCursor(pageRows[pageRows.length - 1]) : null;

  if (!includeUnbilled) {
    return NextResponse.json({
      items: pageRows.map(toInvoiceDto),
      nextCursor,
      hasMore,
    });
  }

  const [unbilledRows, employers] = await Promise.all([
    prisma.workLog.findMany({
      where: { workerId, invoiceId: null },
      include: {
        employer: true,
        attachments: true,
        invoice: { select: { id: true, invoiceNumber: true, status: true } },
      },
      orderBy: [{ workDate: "desc" }, { recordedAt: "desc" }, { id: "desc" }],
    }),
    prisma.employer.findMany({
      where: { workerId },
      orderBy: { name: "asc" },
    }),
  ]);

  return NextResponse.json({
    items: pageRows.map(toInvoiceDto),
    nextCursor,
    hasMore,
    unbilledLogs: unbilledRows.map(toWorkLogDto),
    employers: employers.map(toEmployerDto),
  });
}

export async function POST(request: Request) {
  await ensureSeeded();
  const prisma = await getReadyPrisma();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = createInvoiceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed." },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const uniqueWorkLogIds = Array.from(new Set(data.workLogIds));
  if (uniqueWorkLogIds.length !== data.workLogIds.length) {
    return NextResponse.json(
      { error: "Duplicate work log IDs in selection." },
      { status: 400 },
    );
  }

  const [worker, employer] = await Promise.all([
    prisma.worker.findUnique({ where: { id: data.workerId } }),
    prisma.employer.findUnique({ where: { id: data.employerId } }),
  ]);

  if (!worker) {
    return NextResponse.json({ error: "Worker not found." }, { status: 404 });
  }
  if (!employer || employer.workerId !== data.workerId) {
    return NextResponse.json({ error: "Client not found for this worker." }, { status: 404 });
  }

  const year = getTodayIST().slice(0, 4);

  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const created = await prisma.$transaction(async (tx) => {
        const workLogs = await tx.workLog.findMany({
          where: {
            id: { in: uniqueWorkLogIds },
            workerId: data.workerId,
          },
        });

        if (workLogs.length !== uniqueWorkLogIds.length) {
          throw new InvoiceApiError(400, "Chune gaye kuch kaam record mein nahi mile.");
        }

        if (workLogs.some((log) => log.employerId !== null && log.employerId !== data.employerId)) {
          throw new InvoiceApiError(
            400,
            "Ek bill mein sirf ek hi client ke kaam chune ja sakte hain.",
          );
        }

        if (workLogs.some((log) => log.invoiceId !== null)) {
          throw new InvoiceApiError(
            409,
            "Chune gaye kuch kaam pehle se kisi bill mein shamil hain. Duplicate bill nahi banaya ja sakta.",
          );
        }

        const totalAmount = workLogs.reduce((sum, log) => sum + computePendingAmount(log), 0);
        if (totalAmount <= 0) {
          throw new InvoiceApiError(
            400,
            "Chune gaye kaam par koi baki rashi (pending dues) nahi hai.",
          );
        }

        const yearlyCount = await tx.invoice.count({
          where: { invoiceNumber: { startsWith: `INV-${year}-` } },
        });
        const seqStr = String(yearlyCount + 1 + attempt).padStart(3, "0");
        const candidateNumber =
          attempt === 0
            ? `INV-${year}-${seqStr}`
            : `INV-${year}-${seqStr}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

        const defaultReminder = `Namaste ${employer.name} ji, aapke kaam ke ₹${totalAmount.toLocaleString("en-IN")} rupaye baki hain. Kripya suvidha ke anusaar payment kar dein. Dhanyavaad.`;
        const reminderText = data.reminderText?.trim() || defaultReminder;

        const inv = await tx.invoice.create({
          data: {
            workerId: data.workerId,
            employerId: data.employerId,
            invoiceNumber: candidateNumber,
            totalAmount,
            paidAmount: 0,
            status: "unpaid",
            reminderText,
          },
        });

        const claimResult = await tx.workLog.updateMany({
          where: {
            id: { in: uniqueWorkLogIds },
            workerId: data.workerId,
            invoiceId: null,
          },
          data: {
            invoiceId: inv.id,
            employerId: data.employerId,
          },
        });

        if (claimResult.count !== uniqueWorkLogIds.length) {
          throw new InvoiceApiError(
            409,
            "Chune gaye kuch kaam pehle se kisi bill mein shamil hain. Duplicate bill nahi banaya ja sakta.",
          );
        }

        const full = await tx.invoice.findUniqueOrThrow({
          where: { id: inv.id },
          include: {
            employer: true,
            workLogs: { orderBy: [{ workDate: "desc" }, { recordedAt: "desc" }] },
            attachments: true,
          },
        });

        return full;
      });

      return NextResponse.json({ invoice: toInvoiceDto(created) }, { status: 201 });
    } catch (err) {
      if (err instanceof InvoiceApiError) {
        return NextResponse.json({ error: err.message }, { status: err.status });
      }
      const code = (err as { code?: string })?.code;
      if (code === "P2002" && attempt < 3) {
        continue;
      }
      throw err;
    }
  }

  return NextResponse.json({ error: "Could not allocate unique invoice number." }, { status: 500 });
}
