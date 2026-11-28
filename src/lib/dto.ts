import type {
  Attachment,
  Employer,
  Invoice,
  WorkLog,
  Worker,
} from "@prisma/client";
import {
  buildWhatsAppUrl,
  computePassportTotals,
  computePendingAmount,
  getTodayIST,
} from "./money";
import type {
  AttachmentDto,
  EmployerDto,
  InvoiceDto,
  InvoiceStatus,
  PublicPassportDto,
  PublicWorkLogDto,
  WorkLogDto,
  WorkerDto,
} from "./types";

export function parseSkillsJson(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
    }
  } catch {
    // Ignore malformed JSON and treat as empty skills list
  }
  return [];
}

export function toAttachmentDto(att: Attachment): AttachmentDto {
  return {
    id: att.id,
    fileUrl: att.fileUrl,
    caption: att.caption ?? null,
    uploadedAt: att.uploadedAt.toISOString(),
  };
}

export function toEmployerDto(emp: Employer): EmployerDto {
  return {
    id: emp.id,
    workerId: emp.workerId,
    name: emp.name,
    phone: emp.phone ?? null,
    defaultSite: emp.defaultSite ?? null,
  };
}

export function toWorkerDto(
  worker: Worker & { _count?: { workLogs: number; invoices: number } },
): WorkerDto {
  return {
    id: worker.id,
    fullName: worker.fullName,
    phone: worker.phone ?? null,
    primaryTrade: worker.primaryTrade,
    city: worker.city ?? null,
    upiId: worker.upiId ?? null,
    publicSlug: worker.publicSlug,
    publicEnabled: worker.publicEnabled,
    createdAt: worker.createdAt.toISOString(),
    workLogCount: worker._count?.workLogs,
    invoiceCount: worker._count?.invoices,
  };
}

export type FullWorkLogRecord = WorkLog & {
  employer: Employer | null;
  attachments: Attachment[];
  invoice?: Pick<Invoice, "id" | "invoiceNumber" | "status"> | null;
};

export function toWorkLogDto(log: FullWorkLogRecord): WorkLogDto {
  const pendingAmount = computePendingAmount({
    wageAgreed: log.wageAgreed,
    amountReceived: log.amountReceived,
    advanceAmount: log.advanceAmount,
    materialCost: log.materialCost,
    deductMaterial: log.deductMaterial,
  });

  return {
    id: log.id,
    workerId: log.workerId,
    employerId: log.employerId ?? null,
    employerName: log.employer?.name ?? null,
    invoiceId: log.invoiceId ?? null,
    invoiceNumber: log.invoice?.invoiceNumber ?? null,
    invoiceStatus: (log.invoice?.status as InvoiceStatus | undefined) ?? null,
    workDate: log.workDate,
    taskSummary: log.taskSummary,
    skills: parseSkillsJson(log.skillsJson),
    hoursWorked: log.hoursWorked,
    location: log.location ?? null,
    wageAgreed: log.wageAgreed,
    amountReceived: log.amountReceived,
    advanceAmount: log.advanceAmount,
    materialCost: log.materialCost,
    materialsNote: log.materialsNote ?? null,
    deductMaterial: log.deductMaterial,
    pendingAmount,
    rawTranscript: log.rawTranscript,
    recordedAt: log.recordedAt.toISOString(),
    attachments: log.attachments.map(toAttachmentDto),
  };
}

export type FullInvoiceRecord = Invoice & {
  employer: Employer;
  workLogs: WorkLog[];
  attachments: Attachment[];
};

export function toInvoiceDto(inv: FullInvoiceRecord): InvoiceDto {
  const balanceDue = Math.max(0, inv.totalAmount - inv.paidAmount);
  const reminder =
    inv.reminderText ??
    `Namaste ${inv.employer.name} ji, aapke kaam ke ₹${balanceDue.toLocaleString("en-IN")} rupaye baki hain. Kripya suvidha ke anusaar payment kar dein. Dhanyavaad.`;

  return {
    id: inv.id,
    workerId: inv.workerId,
    employerId: inv.employerId,
    employerName: inv.employer.name,
    employerPhone: inv.employer.phone ?? null,
    employerDefaultSite: inv.employer.defaultSite ?? null,
    invoiceNumber: inv.invoiceNumber,
    totalAmount: inv.totalAmount,
    paidAmount: inv.paidAmount,
    balanceDue,
    status: inv.status as InvoiceStatus,
    reminderText: reminder,
    disputeNote: inv.disputeNote ?? null,
    waMeUrl: buildWhatsAppUrl(reminder, inv.employer.phone),
    issuedAt: inv.issuedAt.toISOString(),
    updatedAt: inv.updatedAt.toISOString(),
    workLogs: inv.workLogs.map((log) => ({
      id: log.id,
      workDate: log.workDate,
      taskSummary: log.taskSummary,
      hoursWorked: log.hoursWorked,
      wageAgreed: log.wageAgreed,
      amountReceived: log.amountReceived,
      advanceAmount: log.advanceAmount,
      materialCost: log.materialCost,
      deductMaterial: log.deductMaterial,
      pendingAmount: computePendingAmount({
        wageAgreed: log.wageAgreed,
        amountReceived: log.amountReceived,
        advanceAmount: log.advanceAmount,
        materialCost: log.materialCost,
        deductMaterial: log.deductMaterial,
      }),
    })),
    attachments: inv.attachments.map(toAttachmentDto),
  };
}

// Strict allowlist mapper for public /passport/:slug route & public JSON/PDF.
// Excludes phone, upiId, rawTranscript, and internal IDs (id, workerId, employerId, invoiceId).
export function toPublicPassportDto(
  worker: Pick<Worker, "fullName" | "primaryTrade" | "city" | "publicSlug">,
  logs: FullWorkLogRecord[],
): PublicPassportDto {
  const parsedLogs = logs.map((log) => ({
    workDate: log.workDate,
    wageAgreed: log.wageAgreed,
    amountReceived: log.amountReceived,
    advanceAmount: log.advanceAmount,
    materialCost: log.materialCost,
    deductMaterial: log.deductMaterial,
    skills: parseSkillsJson(log.skillsJson),
  }));

  const { kpis, skills } = computePassportTotals(parsedLogs);

  const publicLogs: PublicWorkLogDto[] = logs.map((log) => ({
    workDate: log.workDate,
    employerName: log.employer?.name ?? null,
    taskSummary: log.taskSummary,
    skills: parseSkillsJson(log.skillsJson),
    hoursWorked: log.hoursWorked,
    location: log.location ?? null,
    wageAgreed: log.wageAgreed,
    amountReceived: log.amountReceived,
    advanceAmount: log.advanceAmount,
    materialCost: log.materialCost,
    materialsNote: log.materialsNote ?? null,
    deductMaterial: log.deductMaterial,
    pendingAmount: computePendingAmount({
      wageAgreed: log.wageAgreed,
      amountReceived: log.amountReceived,
      advanceAmount: log.advanceAmount,
      materialCost: log.materialCost,
      deductMaterial: log.deductMaterial,
    }),
    recordedAt: log.recordedAt.toISOString(),
    attachmentUrls: log.attachments.map((att) => att.fileUrl),
    selfReported: true,
  }));

  return {
    fullName: worker.fullName,
    primaryTrade: worker.primaryTrade,
    city: worker.city ?? null,
    publicSlug: worker.publicSlug,
    kpis,
    skills,
    logs: publicLogs,
    selfReportedLabel: "Worker-recorded (Self-reported)",
    generatedAt: getTodayIST(),
  };
}
