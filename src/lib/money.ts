import type { PassportKpisDto, SkillStatDto } from "./types";

export interface WageFields {
  wageAgreed: number;
  amountReceived: number;
  advanceAmount: number;
  materialCost: number;
  deductMaterial?: boolean;
}

// Authoritative server-side financial formula:
// pending = wage_agreed - amount_received - advance_amount
// Material cost stays separate unless the worker explicitly confirms deduction.
export function computePendingAmount(fields: WageFields): number {
  const wageAgreed = Math.max(0, Math.round(fields.wageAgreed));
  const amountReceived = Math.max(0, Math.round(fields.amountReceived));
  const advanceAmount = Math.max(0, Math.round(fields.advanceAmount));
  const materialCost = Math.max(0, Math.round(fields.materialCost));
  const materialDeduction = fields.deductMaterial ? materialCost : 0;
  return Math.max(0, wageAgreed - amountReceived - advanceAmount - materialDeduction);
}

export interface PassportSummaryInput extends WageFields {
  workDate: string;
  skills: string[];
}

export function computePassportTotals(logs: PassportSummaryInput[]): {
  kpis: PassportKpisDto;
  skills: SkillStatDto[];
} {
  const distinctDays = new Set<string>();
  const skillCounts = new Map<string, number>();

  let totalAgreed = 0;
  let totalReceived = 0;
  let totalAdvances = 0;
  let totalPending = 0;
  let totalMaterialCost = 0;

  for (const log of logs) {
    distinctDays.add(log.workDate);
    totalAgreed += Math.round(log.wageAgreed);
    totalAdvances += Math.round(log.advanceAmount);
    // Received total counts direct wage receipts plus advances received once (never twice).
    totalReceived += Math.round(log.amountReceived) + Math.round(log.advanceAmount);
    totalPending += computePendingAmount(log);
    totalMaterialCost += Math.round(log.materialCost);

    for (const skill of log.skills) {
      const normalized = skill.trim();
      if (!normalized) continue;
      skillCounts.set(normalized, (skillCounts.get(normalized) ?? 0) + 1);
    }
  }

  const skills: SkillStatDto[] = Array.from(skillCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  return {
    kpis: {
      totalDaysWorked: distinctDays.size,
      totalRecords: logs.length,
      totalAgreed,
      totalReceived,
      totalAdvances,
      totalPending,
      totalMaterialCost,
    },
    skills,
  };
}

export function formatINR(amount: number): string {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

export function formatPdfINR(amount: number): string {
  return `Rs. ${Math.round(amount).toLocaleString("en-IN")}`;
}

export function getTodayIST(reference: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(reference);

  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function shiftDaysIST(deltaDays: number, reference: Date = new Date()): string {
  const today = getTodayIST(reference);
  const [y, m, d] = today.split("-").map(Number);
  const utc = Date.UTC(y, m - 1, d + deltaDays);
  return new Date(utc).toISOString().slice(0, 10);
}

export function formatDateDisplayIST(ymdOrIso: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(ymdOrIso)) {
    const [y, m, d] = ymdOrIso.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "UTC",
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(dt);
  }
  const dt = new Date(ymdOrIso);
  if (Number.isNaN(dt.getTime())) return ymdOrIso;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(dt);
}

export function buildWhatsAppUrl(message: string, phone?: string | null): string {
  const encoded = encodeURIComponent(message);
  if (phone) {
    const digits = phone.replace(/\D/g, "");
    if (digits.length === 10) {
      return `https://wa.me/91${digits}?text=${encoded}`;
    }
    if (digits.length > 10) {
      return `https://wa.me/${digits}?text=${encoded}`;
    }
  }
  return `https://wa.me/?text=${encoded}`;
}
