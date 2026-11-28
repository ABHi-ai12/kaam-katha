import { describe, expect, it } from "vitest";
import {
  buildWhatsAppUrl,
  computePassportTotals,
  computePendingAmount,
  formatDateDisplayIST,
  formatINR,
  formatPdfINR,
  shiftDaysIST,
} from "@/lib/money";

describe("computePendingAmount", () => {
  it("keeps material cost separate unless deductMaterial is explicitly true", () => {
    expect(
      computePendingAmount({
        wageAgreed: 900,
        amountReceived: 0,
        advanceAmount: 300,
        materialCost: 150,
        deductMaterial: false,
      }),
    ).toBe(600);

    expect(
      computePendingAmount({
        wageAgreed: 900,
        amountReceived: 0,
        advanceAmount: 300,
        materialCost: 150,
        deductMaterial: true,
      }),
    ).toBe(450);
  });

  it("clamps pending amount at 0 when payments exceed wage", () => {
    expect(
      computePendingAmount({
        wageAgreed: 500,
        amountReceived: 400,
        advanceAmount: 200,
        materialCost: 0,
      }),
    ).toBe(0);
  });
});

describe("computePassportTotals", () => {
  it("aggregates distinct work days, single-counted advances, and separate material cost", () => {
    const { kpis, skills } = computePassportTotals([
      {
        workDate: "2026-11-28",
        wageAgreed: 900,
        amountReceived: 0,
        advanceAmount: 300,
        materialCost: 150,
        deductMaterial: false,
        skills: ["Putty", "Primer"],
      },
      {
        workDate: "2026-11-28",
        wageAgreed: 1200,
        amountReceived: 300,
        advanceAmount: 0,
        materialCost: 0,
        deductMaterial: false,
        skills: ["Primer", "Wall Painting"],
      },
      {
        workDate: "2026-11-26",
        wageAgreed: 600,
        amountReceived: 0,
        advanceAmount: 0,
        materialCost: 100,
        deductMaterial: false,
        skills: ["Putty"],
      },
    ]);

    expect(kpis).toEqual({
      totalDaysWorked: 2,
      totalRecords: 3,
      totalAgreed: 2700,
      totalReceived: 600, // 0+300 + 300+0 + 0+0 (no double counting!)
      totalAdvances: 300,
      totalPending: 2100, // 600 + 900 + 600
      totalMaterialCost: 250,
    });

    expect(skills[0]?.count).toBe(2);
    expect(skills.map((s) => s.name)).toEqual(["Primer", "Putty", "Wall Painting"]);
  });
});

describe("INR formatting, IST dates, and WhatsApp URL builder", () => {
  it("formats INR values for UI and WinAnsi PDF", () => {
    expect(formatINR(2100)).toBe("₹2,100");
    expect(formatPdfINR(2100)).toBe("Rs. 2,100");
    expect(formatDateDisplayIST("2026-11-28")).toContain("2026");
  });

  it("shifts IST YYYY-MM-DD strings across month boundaries", () => {
    const dec1 = new Date("2026-12-01T10:00:00+05:30");
    expect(shiftDaysIST(-1, dec1)).toBe("2026-11-30");
  });

  it("prefixes 10-digit Indian phone numbers with 91 and falls back cleanly", () => {
    const withPhone = buildWhatsAppUrl("Namaste Ramesh ji, Rs. 2,100 pending", "9876543210");
    expect(withPhone.startsWith("https://wa.me/919876543210?text=")).toBe(true);
    expect(decodeURIComponent(withPhone.split("?text=")[1]!)).toBe(
      "Namaste Ramesh ji, Rs. 2,100 pending",
    );

    const withoutPhone = buildWhatsAppUrl("Bill Rs. 2,100", null);
    expect(withoutPhone.startsWith("https://wa.me/?text=")).toBe(true);
  });
});
