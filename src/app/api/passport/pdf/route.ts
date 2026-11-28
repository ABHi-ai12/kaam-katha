import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/bootstrap";
import { getReadyPrisma } from "@/lib/db";
import { parseSkillsJson, toWorkLogDto } from "@/lib/dto";
import { computePassportTotals, getTodayIST } from "@/lib/money";
import { buildWorkPassportPdf } from "@/lib/pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await ensureSeeded();
    const prisma = await getReadyPrisma();
    const requestedWorkerId = request.nextUrl.searchParams.get("workerId")?.trim();

    const worker = requestedWorkerId
      ? await prisma.worker.findUnique({ where: { id: requestedWorkerId } })
      : await prisma.worker.findFirst({ orderBy: { createdAt: "asc" } });

    if (!worker) {
      return NextResponse.json({ error: "Worker not found." }, { status: 404 });
    }

    const allLogs = await prisma.workLog.findMany({
      where: { workerId: worker.id },
      include: {
        employer: true,
        attachments: true,
        invoice: { select: { id: true, invoiceNumber: true, status: true } },
      },
      orderBy: [{ workDate: "desc" }, { recordedAt: "desc" }, { id: "desc" }],
    });

    const summaryInput = allLogs.map((log) => ({
      workDate: log.workDate,
      wageAgreed: log.wageAgreed,
      amountReceived: log.amountReceived,
      advanceAmount: log.advanceAmount,
      materialCost: log.materialCost,
      deductMaterial: log.deductMaterial,
      skills: parseSkillsJson(log.skillsJson),
    }));

    const { kpis, skills } = computePassportTotals(summaryInput);
    const pdfBytes = buildWorkPassportPdf({
      fullName: worker.fullName,
      primaryTrade: worker.primaryTrade,
      city: worker.city ?? null,
      phone: worker.phone ?? null,
      upiId: worker.upiId ?? null,
      publicSlug: worker.publicSlug,
      kpis,
      skills,
      logs: allLogs.map(toWorkLogDto),
      selfReportedLabel: "Worker-recorded work ledger",
      generatedAt: getTodayIST(),
      isPublic: false,
    });

    const safeSlug = worker.publicSlug.replace(/[^a-zA-Z0-9_-]/g, "-");
    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="kaamkatha-passport-${safeSlug}.pdf"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("Owner Passport PDF error:", err);
    return NextResponse.json({ error: "Failed to generate Passport PDF." }, { status: 500 });
  }
}
