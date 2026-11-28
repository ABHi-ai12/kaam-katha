import { ensureSeeded } from "@/lib/bootstrap";
import { encodeInvoiceCursor, encodeWorkLogCursor } from "@/lib/cursors";
import { getReadyPrisma } from "@/lib/db";
import {
  parseSkillsJson,
  toEmployerDto,
  toInvoiceDto,
  toWorkLogDto,
  toWorkerDto,
} from "@/lib/dto";
import { computePassportTotals } from "@/lib/money";
import type { PassportSummaryDto } from "@/lib/types";
import { AppShell, type AppTabId } from "@/components/AppShell";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; worker?: string }>;
}) {
  await ensureSeeded();
  const prisma = await getReadyPrisma();
  const params = await searchParams;

  const initialTab: AppTabId =
    params.tab === "passport" || params.tab === "bills" || params.tab === "log"
      ? params.tab
      : "log";

  const workersRaw = await prisma.worker.findMany({
    include: {
      _count: {
        select: { workLogs: true, invoices: true },
      },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });

  const initialWorkers = workersRaw.map(toWorkerDto);
  const selectedWorker =
    workersRaw.find(
      (w) =>
        w.id === params.worker ||
        w.publicSlug === params.worker ||
        w.id === "worker-painter",
    ) ??
    workersRaw.find((w) => w.id === "worker-painter") ??
    workersRaw[0];

  if (!selectedWorker) {
    return (
      <main id="main" className="app-main">
        <div className="well-panel section-stack">
          <h1>KaamKatha</h1>
          <p className="field-help">No worker profile is seeded yet.</p>
        </div>
      </main>
    );
  }

  const [allLogsRaw, employersRaw, invoicesRaw] = await Promise.all([
    prisma.workLog.findMany({
      where: { workerId: selectedWorker.id },
      include: {
        employer: true,
        attachments: true,
        invoice: { select: { id: true, invoiceNumber: true, status: true } },
      },
      orderBy: [{ workDate: "desc" }, { recordedAt: "desc" }, { id: "desc" }],
    }),
    prisma.employer.findMany({
      where: { workerId: selectedWorker.id },
      orderBy: { name: "asc" },
    }),
    prisma.invoice.findMany({
      where: { workerId: selectedWorker.id },
      include: {
        employer: true,
        workLogs: {
          orderBy: [{ workDate: "asc" }, { recordedAt: "asc" }, { id: "asc" }],
        },
        attachments: true,
      },
      orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
      take: 21,
    }),
  ]);

  const { kpis, skills } = computePassportTotals(
    allLogsRaw.map((log) => ({
      workDate: log.workDate,
      wageAgreed: log.wageAgreed,
      amountReceived: log.amountReceived,
      advanceAmount: log.advanceAmount,
      materialCost: log.materialCost,
      deductMaterial: log.deductMaterial,
      skills: parseSkillsJson(log.skillsJson),
    })),
  );

  const pageLogsRaw = allLogsRaw.slice(0, 20);
  const logsHasMore = allLogsRaw.length > 20;
  const logsNextCursor =
    logsHasMore && pageLogsRaw.length > 0
      ? encodeWorkLogCursor(pageLogsRaw[pageLogsRaw.length - 1])
      : null;

  const initialPassport: PassportSummaryDto = {
    worker: toWorkerDto(selectedWorker),
    kpis,
    skills,
    employers: employersRaw.map(toEmployerDto),
    records: pageLogsRaw.map(toWorkLogDto),
    nextCursor: logsNextCursor,
    hasMore: logsHasMore,
  };

  const initialUnbilledLogs = allLogsRaw
    .filter((log) => log.invoiceId === null)
    .map(toWorkLogDto);

  const invoicesHasMore = invoicesRaw.length > 20;
  const pageInvoicesRaw = invoicesRaw.slice(0, 20);
  const initialInvoices = pageInvoicesRaw.map(toInvoiceDto);
  const initialInvoicesNextCursor =
    invoicesHasMore && pageInvoicesRaw.length > 0
      ? encodeInvoiceCursor(pageInvoicesRaw[pageInvoicesRaw.length - 1])
      : null;

  return (
    <AppShell
      initialTab={initialTab}
      initialWorkers={initialWorkers}
      initialPassport={initialPassport}
      initialUnbilledLogs={initialUnbilledLogs}
      initialInvoices={initialInvoices}
      initialInvoicesNextCursor={initialInvoicesNextCursor}
      initialInvoicesHasMore={invoicesHasMore}
    />
  );
}
