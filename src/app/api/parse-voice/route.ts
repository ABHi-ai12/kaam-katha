import { NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/bootstrap";
import { getReadyPrisma } from "@/lib/db";
import { toEmployerDto, toWorkLogDto } from "@/lib/dto";
import { extractWithLlmOrFallback } from "@/lib/llm-adapter";
import { getTodayIST } from "@/lib/money";
import { matchEmployerByQuery } from "@/lib/parser";
import { parseVoiceInputSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  await ensureSeeded();
  const prisma = await getReadyPrisma();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = parseVoiceInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid input." },
      { status: 400 },
    );
  }

  const { transcript, workerId } = parsed.data;
  const worker = await prisma.worker.findUnique({ where: { id: workerId } });
  if (!worker) {
    return NextResponse.json({ error: "Worker not found." }, { status: 404 });
  }

  const result = await extractWithLlmOrFallback(transcript, getTodayIST());
  if (result.unclear) {
    return NextResponse.json(result, { status: 200 });
  }

  const employers = await prisma.employer.findMany({
    where: { workerId },
    orderBy: { name: "asc" },
  });

  if (result.intent === "work_log" && result.workLog && result.workLog.employerName) {
    const matched = matchEmployerByQuery(employers, result.workLog.employerName);
    if (matched) {
      result.workLog.employerName = matched.name;
    }
    return NextResponse.json(result, { status: 200 });
  }

  if (result.intent === "invoice_request" && result.invoiceRequest) {
    const matched = matchEmployerByQuery(employers, result.invoiceRequest.employerQuery);

    if (!matched) {
      result.invoiceRequest.amountMismatchNote = result.invoiceRequest.employerQuery
        ? `${result.invoiceRequest.employerQuery} naam ka client record mein nahi mila. Kripya neeche list se sahi client chunein.`
        : "Client ka naam saaf nahi hua. Kripya list se client chunein.";
      return NextResponse.json(result, { status: 200 });
    }

    const unbilledRecords = await prisma.workLog.findMany({
      where: {
        workerId,
        employerId: matched.id,
        invoiceId: null,
      },
      include: {
        employer: true,
        attachments: true,
        invoice: { select: { id: true, invoiceNumber: true, status: true } },
      },
      orderBy: [{ workDate: "desc" }, { recordedAt: "desc" }, { id: "desc" }],
    });

    const unbilledLogs = unbilledRecords.map(toWorkLogDto);
    const unbilledTotal = unbilledLogs.reduce((sum, item) => sum + item.pendingAmount, 0);
    const requestedAmount = result.invoiceRequest.requestedAmount;

    let amountMismatchNote: string | null = null;
    if (unbilledLogs.length === 0) {
      amountMismatchNote = `${matched.name} ke liye koi unbilled kaam pending nahi hai.`;
    } else if (requestedAmount !== null && requestedAmount !== unbilledTotal) {
      amountMismatchNote = `Aapne ₹${requestedAmount.toLocaleString("en-IN")} bola, lekin ${matched.name} ke unbilled logs ka total ₹${unbilledTotal.toLocaleString("en-IN")} hai.`;
    }

    result.invoiceRequest.matchedEmployer = toEmployerDto(matched);
    result.invoiceRequest.unbilledLogs = unbilledLogs;
    result.invoiceRequest.unbilledTotal = unbilledTotal;
    result.invoiceRequest.amountMismatchNote = amountMismatchNote;
  }

  return NextResponse.json(result, { status: 200 });
}
