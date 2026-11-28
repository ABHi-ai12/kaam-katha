import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/bootstrap";
import {
  buildWorkLogCursorWhere,
  decodeWorkLogCursor,
  encodeWorkLogCursor,
} from "@/lib/cursors";
import { getReadyPrisma } from "@/lib/db";
import { toWorkLogDto } from "@/lib/dto";
import { createRecordSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  await ensureSeeded();
  const prisma = await getReadyPrisma();

  const url = new URL(request.url);
  const workerId = url.searchParams.get("workerId")?.trim();
  if (!workerId) {
    return NextResponse.json({ error: "workerId is required." }, { status: 400 });
  }

  const q = url.searchParams.get("q")?.trim() || "";
  const employerId = url.searchParams.get("employerId")?.trim() || "";
  const unbilledOnly = url.searchParams.get("unbilledOnly") === "true" || url.searchParams.get("unbilledOnly") === "1";
  const cursorRaw = url.searchParams.get("cursor")?.trim() || "";
  const limitParam = Number.parseInt(url.searchParams.get("limit") || "20", 10);
  const limit = Number.isFinite(limitParam) ? Math.min(50, Math.max(1, limitParam)) : 20;

  const andClauses: Prisma.WorkLogWhereInput[] = [{ workerId }];
  if (employerId) {
    andClauses.push({ employerId });
  }
  if (unbilledOnly) {
    andClauses.push({ invoiceId: null });
  }
  if (q) {
    andClauses.push({
      OR: [
        { taskSummary: { contains: q } },
        { location: { contains: q } },
        { materialsNote: { contains: q } },
        { skillsJson: { contains: q } },
        { rawTranscript: { contains: q } },
        { employer: { name: { contains: q } } },
      ],
    });
  }

  if (cursorRaw) {
    const cursor = decodeWorkLogCursor(cursorRaw);
    if (!cursor) {
      return NextResponse.json({ error: "Invalid pagination cursor." }, { status: 400 });
    }
    andClauses.push(buildWorkLogCursorWhere(cursor));
  }

  const rows = await prisma.workLog.findMany({
    where: { AND: andClauses },
    include: {
      employer: true,
      attachments: true,
      invoice: {
        select: { id: true, invoiceNumber: true, status: true },
      },
    },
    orderBy: [{ workDate: "desc" }, { recordedAt: "desc" }, { id: "desc" }],
    take: limit + 1,
  });

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const nextCursor =
    hasMore && pageRows.length > 0 ? encodeWorkLogCursor(pageRows[pageRows.length - 1]) : null;

  return NextResponse.json({
    items: pageRows.map(toWorkLogDto),
    nextCursor,
    hasMore,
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

  const parsed = createRecordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed." },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const worker = await prisma.worker.findUnique({ where: { id: data.workerId } });
  if (!worker) {
    return NextResponse.json({ error: "Worker not found." }, { status: 404 });
  }

  const created = await prisma.$transaction(async (tx) => {
    let resolvedEmployerId: string | null = null;
    const cleanedEmployer = data.employerName?.trim() || "";

    if (cleanedEmployer) {
      const existingEmployers = await tx.employer.findMany({
        where: { workerId: data.workerId },
      });
      const exact = existingEmployers.find(
        (emp) => emp.name.trim().toLowerCase() === cleanedEmployer.toLowerCase(),
      );
      if (exact) {
        resolvedEmployerId = exact.id;
      } else {
        const createdEmployer = await tx.employer.create({
          data: {
            workerId: data.workerId,
            name: cleanedEmployer,
            defaultSite: data.location?.trim() || null,
          },
        });
        resolvedEmployerId = createdEmployer.id;
      }
    }

    const normalizedSkills = Array.from(
      new Set(data.skills.map((s) => s.trim()).filter(Boolean)),
    );

    return tx.workLog.create({
      data: {
        workerId: data.workerId,
        employerId: resolvedEmployerId,
        workDate: data.workDate,
        taskSummary: data.taskSummary.trim(),
        skillsJson: JSON.stringify(normalizedSkills),
        hoursWorked: data.hoursWorked,
        location: data.location?.trim() || null,
        wageAgreed: data.wageAgreed,
        amountReceived: data.amountReceived,
        advanceAmount: data.advanceAmount,
        materialCost: data.materialCost,
        materialsNote: data.materialsNote?.trim() || null,
        deductMaterial: data.deductMaterial,
        rawTranscript: data.rawTranscript.trim(),
        ...(data.attachmentUrl
          ? {
              attachments: {
                create: {
                  fileUrl: data.attachmentUrl,
                  caption: data.attachmentCaption?.trim() || null,
                },
              },
            }
          : {}),
      },
      include: {
        employer: true,
        attachments: true,
        invoice: {
          select: { id: true, invoiceNumber: true, status: true },
        },
      },
    });
  });

  return NextResponse.json({ record: toWorkLogDto(created) }, { status: 201 });
}
