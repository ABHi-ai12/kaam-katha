import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/bootstrap";
import {
  buildWorkLogCursorWhere,
  decodeWorkLogCursor,
  encodeWorkLogCursor,
} from "@/lib/cursors";
import { getReadyPrisma } from "@/lib/db";
import { parseSkillsJson, toEmployerDto, toWorkerDto, toWorkLogDto } from "@/lib/dto";
import { computePassportTotals } from "@/lib/money";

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
  const cursorRaw = url.searchParams.get("cursor")?.trim() || "";
  const limitParam = Number.parseInt(url.searchParams.get("limit") || "20", 10);
  const limit = Number.isFinite(limitParam) ? Math.min(50, Math.max(1, limitParam)) : 20;

  const worker = await prisma.worker.findUnique({
    where: { id: workerId },
    include: {
      _count: {
        select: { workLogs: true, invoices: true },
      },
    },
  });

  if (!worker) {
    return NextResponse.json({ error: "Worker not found." }, { status: 404 });
  }

  const andClauses: Prisma.WorkLogWhereInput[] = [{ workerId }];
  if (employerId) {
    andClauses.push({ employerId });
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

  const [employers, allLogsForKpis, pageRowsPlusOne] = await Promise.all([
    prisma.employer.findMany({
      where: { workerId },
      orderBy: { name: "asc" },
    }),
    prisma.workLog.findMany({
      where: { workerId },
      select: {
        workDate: true,
        wageAgreed: true,
        amountReceived: true,
        advanceAmount: true,
        materialCost: true,
        deductMaterial: true,
        skillsJson: true,
      },
    }),
    prisma.workLog.findMany({
      where: { AND: andClauses },
      include: {
        employer: true,
        attachments: true,
        invoice: { select: { id: true, invoiceNumber: true, status: true } },
      },
      orderBy: [{ workDate: "desc" }, { recordedAt: "desc" }, { id: "desc" }],
      take: limit + 1,
    }),
  ]);

  const { kpis, skills } = computePassportTotals(
    allLogsForKpis.map((log) => ({
      workDate: log.workDate,
      wageAgreed: log.wageAgreed,
      amountReceived: log.amountReceived,
      advanceAmount: log.advanceAmount,
      materialCost: log.materialCost,
      deductMaterial: log.deductMaterial,
      skills: parseSkillsJson(log.skillsJson),
    })),
  );

  const hasMore = pageRowsPlusOne.length > limit;
  const pageRows = hasMore ? pageRowsPlusOne.slice(0, limit) : pageRowsPlusOne;
  const nextCursor =
    hasMore && pageRows.length > 0 ? encodeWorkLogCursor(pageRows[pageRows.length - 1]) : null;

  return NextResponse.json({
    worker: toWorkerDto(worker),
    kpis,
    skills,
    employers: employers.map(toEmployerDto),
    records: pageRows.map(toWorkLogDto),
    nextCursor,
    hasMore,
  });
}
