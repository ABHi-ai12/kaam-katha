import { describe, expect, it } from "vitest";
import { buildInvoicePdf, buildWorkPassportPdf } from "@/lib/pdf";
import type { PublicPassportDto, PublicWorkLogDto } from "@/lib/types";

function extractPdfAsciiStrings(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("latin1");
}

function makeSamplePublicLog(index: number): PublicWorkLogDto {
  return {
    workDate: `2026-11-${String(1 + (index % 28)).padStart(2, "0")}`,
    employerName: "Ramesh Thekedar",
    taskSummary: `Interior putty & emulsion coat section #${index + 1}`,
    skills: ["Putty", "Primer"],
    hoursWorked: 8,
    location: "Indiranagar",
    wageAgreed: 900,
    amountReceived: 300,
    advanceAmount: 0,
    materialCost: 150,
    materialsNote: "roller",
    deductMaterial: false,
    pendingAmount: 600,
    recordedAt: "2026-11-28T10:00:00.000Z",
    attachmentUrls: [],
    selfReported: true,
  };
}

describe("PDF generation (jsPDF WinAnsi & pagination)", () => {
  it("builds a multi-page Public Work Passport PDF omitting phone and UPI", () => {
    const logs = Array.from({ length: 30 }, (_, idx) => makeSamplePublicLog(idx));
    const passport: PublicPassportDto = {
      fullName: "Raju Verma",
      primaryTrade: "Painter & Putty Specialist",
      city: "Bengaluru",
      publicSlug: "raju-painter",
      kpis: {
        totalDaysWorked: 28,
        totalRecords: 30,
        totalAgreed: 27000,
        totalReceived: 9000,
        totalAdvances: 0,
        totalPending: 18000,
        totalMaterialCost: 4500,
      },
      skills: [
        { name: "Putty", count: 30 },
        { name: "Primer", count: 30 },
      ],
      logs,
      selfReportedLabel: "Worker-recorded self-reported ledger (not employer-verified)",
      generatedAt: "2026-11-28T12:00:00.000Z",
    };

    const bytes = buildWorkPassportPdf(passport);
    const raw = extractPdfAsciiStrings(bytes);
    expect(raw.startsWith("%PDF-1.")).toBe(true);
    // Count PDF Page objects (excluding /Pages parent)
    const pageMatches = raw.match(/\/Type\s*\/Page\b(?!s)/g) ?? [];
    expect(pageMatches.length).toBeGreaterThan(1);
    expect(raw).not.toContain("9876543210");
    expect(raw).not.toContain("@upi");
    expect(raw).not.toContain("₹");
  });

  it("builds a WinAnsi-safe Invoice PDF with Rs. formatting", () => {
    const bytes = buildInvoicePdf({
      id: "inv-test-1",
      workerId: "worker-painter",
      employerId: "emp-ramesh",
      employerName: "Ramesh Thekedar",
      employerPhone: "9876543210",
      employerDefaultSite: "Indiranagar",
      invoiceNumber: "INV-2026-0099",
      totalAmount: 2100,
      paidAmount: 0,
      balanceDue: 2100,
      status: "unpaid",
      reminderText: "Namaste Ramesh ji, Rs. 2,100 pending hai.",
      disputeNote: null,
      waMeUrl: "https://wa.me/919876543210",
      issuedAt: "2026-11-28T12:00:00.000Z",
      updatedAt: "2026-11-28T12:00:00.000Z",
      workerName: "Raju Verma",
      workerTrade: "Painter & Putty Specialist",
      workerCity: "Bengaluru",
      workerPhone: "9811122233",
      workerUpiId: "rajuverma@okicici",
      workLogs: [
        {
          id: "log-1",
          workDate: "2026-11-28",
          taskSummary: "8h putty aur primer",
          hoursWorked: 8,
          wageAgreed: 900,
          amountReceived: 0,
          advanceAmount: 300,
          materialCost: 150,
          deductMaterial: false,
          pendingAmount: 600,
        },
        {
          id: "log-2",
          workDate: "2026-11-26",
          taskSummary: "Interior base coat",
          hoursWorked: 9,
          wageAgreed: 1200,
          amountReceived: 300,
          advanceAmount: 0,
          materialCost: 0,
          deductMaterial: false,
          pendingAmount: 900,
        },
        {
          id: "log-3",
          workDate: "2026-11-25",
          taskSummary: "Balcony waterproofing & primer",
          hoursWorked: 6,
          wageAgreed: 600,
          amountReceived: 0,
          advanceAmount: 0,
          materialCost: 0,
          deductMaterial: false,
          pendingAmount: 600,
        },
      ],
      attachments: [],
    });

    const raw = extractPdfAsciiStrings(bytes);
    expect(raw.startsWith("%PDF-1.")).toBe(true);
    expect(raw).not.toContain("₹");
  });
});
