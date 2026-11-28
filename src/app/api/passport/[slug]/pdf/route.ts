import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/bootstrap";
import { getReadyPrisma } from "@/lib/db";
import { toPublicPassportDto } from "@/lib/dto";
import { buildWorkPassportPdf } from "@/lib/pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    await ensureSeeded();
    const prisma = await getReadyPrisma();
    const { slug } = await context.params;

    const worker = await prisma.worker.findUnique({
      where: { publicSlug: slug },
    });

    if (!worker || !worker.publicEnabled) {
      return NextResponse.json(
        { error: "Public Work Passport not found or sharing is disabled." },
        { status: 404 },
      );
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

    const publicDto = toPublicPassportDto(worker, allLogs);
    const pdfBytes = buildWorkPassportPdf(publicDto);
    const safeSlug = publicDto.publicSlug.replace(/[^a-zA-Z0-9_-]/g, "-");

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="kaamkatha-${safeSlug}.pdf"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("Public Passport PDF error:", err);
    return NextResponse.json({ error: "Failed to generate public Passport PDF." }, { status: 500 });
  }
}
