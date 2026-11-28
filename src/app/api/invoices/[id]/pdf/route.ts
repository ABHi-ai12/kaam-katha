import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/bootstrap";
import { getReadyPrisma } from "@/lib/db";
import { toInvoiceDto } from "@/lib/dto";
import { buildInvoicePdf } from "@/lib/pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await ensureSeeded();
    const prisma = await getReadyPrisma();
    const { id } = await context.params;

    const invoice = await prisma.invoice.findUnique({
      where: { id },
      include: {
        worker: true,
        employer: true,
        workLogs: {
          orderBy: [{ workDate: "asc" }, { recordedAt: "asc" }, { id: "asc" }],
        },
        attachments: true,
      },
    });

    if (!invoice) {
      return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
    }

    const dto = toInvoiceDto(invoice);
    const pdfBytes = buildInvoicePdf({
      ...dto,
      workerName: invoice.worker.fullName,
      workerTrade: invoice.worker.primaryTrade,
      workerCity: invoice.worker.city ?? null,
      workerPhone: invoice.worker.phone ?? null,
      workerUpiId: invoice.worker.upiId ?? null,
    });

    const safeNumber = invoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, "-");
    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="kaamkatha-${safeNumber}.pdf"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("Invoice PDF error:", err);
    return NextResponse.json({ error: "Failed to generate Invoice PDF." }, { status: 500 });
  }
}
