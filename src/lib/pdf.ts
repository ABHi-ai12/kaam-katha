import { jsPDF } from "jspdf";
import { formatDateDisplayIST, formatPdfINR, getTodayIST } from "./money";
import type {
  InvoiceDto,
  PassportKpisDto,
  PublicPassportDto,
  PublicWorkLogDto,
  SkillStatDto,
  WorkLogDto,
} from "./types";

export interface OwnerPassportData {
  fullName: string;
  primaryTrade: string;
  city: string | null;
  phone?: string | null;
  upiId?: string | null;
  publicSlug: string;
  kpis: PassportKpisDto;
  skills: SkillStatDto[];
  logs: Array<WorkLogDto | PublicWorkLogDto>;
  selfReportedLabel?: string;
  generatedAt?: string;
  isPublic?: boolean;
}

export interface InvoiceDetailData extends InvoiceDto {
  workerName: string;
  workerTrade?: string;
  workerCity?: string | null;
  workerPhone?: string | null;
  workerUpiId?: string | null;
}

// Convert Unicode symbols (such as ₹, dashes, curly quotes, ellipsis) to pure WinAnsi-safe ASCII
// so jsPDF's standard Helvetica font never emits garbled glyphs.
function toWinAnsiSafe(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .replace(/₹\s*/g, "Rs. ")
    .replace(/[\u2014\u2013]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isPublicPassport(
  passport: PublicPassportDto | OwnerPassportData,
): passport is PublicPassportDto {
  if ("isPublic" in passport && passport.isPublic === false) {
    return false;
  }
  if ("isPublic" in passport && passport.isPublic === true) {
    return true;
  }
  return !("phone" in passport) && !("upiId" in passport);
}

function drawPassportHeader(
  doc: jsPDF,
  passport: PublicPassportDto | OwnerPassportData,
  publicMode: boolean,
  generatedLabel: string,
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;

  // Top brand band in pharmacy green-black ink tone
  doc.setFillColor(27, 122, 83);
  doc.rect(0, 0, pageWidth, 24, "F");

  doc.setTextColor(250, 249, 244);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text("KaamKatha - Worker-Owned Work Passport", margin, 11);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text("Har Kaam Ka Hisaab, Ab Awaaz Ke Saath", margin, 17.5);
  doc.text(`Generated: ${toWinAnsiSafe(generatedLabel)}`, pageWidth - margin, 17.5, {
    align: "right",
  });

  // Worker summary header
  let y = 33;
  doc.setTextColor(30, 42, 36);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(toWinAnsiSafe(passport.fullName), margin, y);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(68, 84, 76);
  const tradeCity = [passport.primaryTrade, passport.city].filter(Boolean).join(", ");
  doc.text(toWinAnsiSafe(tradeCity), margin, y + 6);

  // Honest self-reported notice (never claim third-party verification)
  const honestyText = toWinAnsiSafe(
    passport.selfReportedLabel || "Self-reported / Worker-recorded ledger",
  );
  doc.setFillColor(238, 244, 240);
  doc.setDrawColor(198, 212, 203);
  doc.roundedRect(pageWidth - margin - 76, y - 5, 76, 13, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(27, 100, 68);
  doc.text(honestyText, pageWidth - margin - 38, y + 0.5, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(84, 98, 90);
  doc.text("Worker-controlled record", pageWidth - margin - 38, y + 5, {
    align: "center",
  });

  y += 12;
  // Never emit phone or UPI on public exports
  if (!publicMode && "phone" in passport) {
    const privateBits: string[] = [];
    if (passport.phone) privateBits.push(`Phone: ${passport.phone}`);
    if (passport.upiId) privateBits.push(`UPI: ${passport.upiId}`);
    if (privateBits.length > 0) {
      doc.setFontSize(9);
      doc.setTextColor(58, 72, 65);
      doc.text(toWinAnsiSafe(privateBits.join(" | ")), margin, y);
      y += 6;
    }
  }

  return y + 2;
}

function drawPassportTableHeader(doc: jsPDF, y: number): number {
  const margin = 14;
  const pageWidth = doc.internal.pageSize.getWidth();
  const tableWidth = pageWidth - margin * 2;

  doc.setFillColor(232, 239, 234);
  doc.rect(margin, y, tableWidth, 7.5, "F");
  doc.setDrawColor(196, 208, 200);
  doc.line(margin, y, margin + tableWidth, y);
  doc.line(margin, y + 7.5, margin + tableWidth, y + 7.5);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(30, 42, 36);

  doc.text("Date", margin + 2, y + 5);
  doc.text("Client", margin + 26, y + 5);
  doc.text("Task Summary", margin + 62, y + 5);
  doc.text("Hrs", margin + 118, y + 5, { align: "right" });
  doc.text("Agreed", margin + 139, y + 5, { align: "right" });
  doc.text("Recd/Adv", margin + 161, y + 5, { align: "right" });
  doc.text("Pending", margin + tableWidth - 2, y + 5, { align: "right" });

  return y + 7.5;
}

export function buildWorkPassportPdf(
  passport: PublicPassportDto | OwnerPassportData,
): Uint8Array {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const publicMode = isPublicPassport(passport);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  const generatedRaw = passport.generatedAt || getTodayIST();
  const generatedLabel = `${formatDateDisplayIST(generatedRaw)} (IST)`;

  let y = drawPassportHeader(doc, passport, publicMode, generatedLabel);

  // KPI summary grid (2 rows x 3 cols)
  const kpiBoxW = (contentWidth - 6) / 3;
  const kpiBoxH = 14;
  const kpiItems = [
    { label: "Total Days Worked", val: `${passport.kpis.totalDaysWorked} days (${passport.kpis.totalRecords} logs)` },
    { label: "Total Agreed Wages", val: formatPdfINR(passport.kpis.totalAgreed) },
    {
      label: "Received (incl. advances)",
      val: `${formatPdfINR(passport.kpis.totalReceived)} (Adv: ${formatPdfINR(passport.kpis.totalAdvances)})`,
    },
    { label: "Pending Dues", val: formatPdfINR(passport.kpis.totalPending) },
    { label: "Material Cost (separate)", val: formatPdfINR(passport.kpis.totalMaterialCost) },
    { label: "Public Slug", val: `/passport/${passport.publicSlug}` },
  ];

  for (let i = 0; i < kpiItems.length; i++) {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const bx = margin + col * (kpiBoxW + 3);
    const by = y + row * (kpiBoxH + 3);

    doc.setFillColor(248, 246, 240);
    doc.setDrawColor(210, 218, 212);
    doc.roundedRect(bx, by, kpiBoxW, kpiBoxH, 1.5, 1.5, "FD");

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(82, 96, 88);
    doc.text(toWinAnsiSafe(kpiItems[i].label), bx + 3, by + 5);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(27, 42, 34);
    const valLines = doc.splitTextToSize(toWinAnsiSafe(kpiItems[i].val), kpiBoxW - 6) as string[];
    doc.text(valLines[0] || "", bx + 3, by + 10.8);
  }

  y += kpiBoxH * 2 + 10;

  // Skills strip
  const skillsLabel =
    passport.skills.length > 0
      ? passport.skills.map((s) => `${s.name} (${s.count})`).join(", ")
      : "No tagged skills yet";
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(30, 42, 36);
  doc.text("Skills:", margin, y);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(58, 72, 65);
  const skillLines = doc.splitTextToSize(toWinAnsiSafe(skillsLabel), contentWidth - 14) as string[];
  doc.text(skillLines, margin + 14, y);
  y += Math.max(6, skillLines.length * 4.2) + 4;

  // Section heading for chronological work ledger
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(27, 42, 34);
  doc.text("Work Ledger History", margin, y);
  y += 4;

  y = drawPassportTableHeader(doc, y);

  const logs = [...passport.logs];
  if (logs.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(82, 96, 88);
    doc.text("No work logs recorded yet.", margin + 2, y + 7);
    y += 12;
  } else {
    for (const log of logs) {
      const dateStr = toWinAnsiSafe(formatDateDisplayIST(log.workDate));
      const clientStr = toWinAnsiSafe(log.employerName || "Direct / Self");
      const taskText = toWinAnsiSafe(
        log.location ? `${log.taskSummary} (${log.location})` : log.taskSummary,
      );
      const clientLines = doc.splitTextToSize(clientStr, 33) as string[];
      const taskLines = doc.splitTextToSize(taskText, 48) as string[];
      const lineCount = Math.max(clientLines.length, taskLines.length, 1);
      const rowHeight = Math.max(7.5, lineCount * 4 + 3.5);

      if (y + rowHeight > pageHeight - 18) {
        doc.addPage();
        y = 16;
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9.5);
        doc.setTextColor(30, 42, 36);
        doc.text(
          `KaamKatha Work Passport - ${toWinAnsiSafe(passport.fullName)} (continued)`,
          margin,
          y,
        );
        y += 5;
        y = drawPassportTableHeader(doc, y);
      }

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(30, 42, 36);

      const textY = y + 4.5;
      doc.text(dateStr, margin + 2, textY);
      doc.text(clientLines, margin + 26, textY);
      doc.text(taskLines, margin + 62, textY);
      doc.text(String(log.hoursWorked), margin + 118, textY, { align: "right" });
      doc.text(formatPdfINR(log.wageAgreed), margin + 139, textY, { align: "right" });
      doc.text(formatPdfINR(log.amountReceived + log.advanceAmount), margin + 161, textY, {
        align: "right",
      });
      doc.setFont("helvetica", "bold");
      doc.text(formatPdfINR(log.pendingAmount), margin + contentWidth - 2, textY, {
        align: "right",
      });

      doc.setDrawColor(225, 232, 227);
      doc.line(margin, y + rowHeight, margin + contentWidth, y + rowHeight);
      y += rowHeight;
    }
  }

  // Page footers across all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(96, 108, 101);
    doc.text(
      "Worker-recorded ledger via KaamKatha. Self-reported work proof; does not adjudicate legal disputes.",
      margin,
      pageHeight - 8,
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 8, {
      align: "right",
    });
  }

  return new Uint8Array(doc.output("arraybuffer"));
}

function formatStatusLabel(status: InvoiceDto["status"]): string {
  switch (status) {
    case "paid":
      return "PAID";
    case "partial":
      return "PARTIALLY PAID";
    case "disputed":
      return "DISPUTED";
    default:
      return "UNPAID";
  }
}

export function buildInvoicePdf(invoice: InvoiceDetailData): Uint8Array {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // Header bar
  doc.setFillColor(27, 122, 83);
  doc.rect(0, 0, pageWidth, 24, "F");

  doc.setTextColor(250, 249, 244);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text("KaamKatha - Kaam ka Bill / Invoice", margin, 11);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text(`Invoice No: ${toWinAnsiSafe(invoice.invoiceNumber)}`, margin, 17.5);
  doc.text(
    `Issued: ${toWinAnsiSafe(formatDateDisplayIST(invoice.issuedAt))} (IST)`,
    pageWidth - margin,
    17.5,
    { align: "right" },
  );

  // Status badge & metadata
  let y = 32;
  doc.setFillColor(238, 244, 240);
  doc.setDrawColor(190, 206, 196);
  doc.roundedRect(pageWidth - margin - 46, y - 4.5, 46, 9, 1.5, 1.5, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(27, 100, 68);
  doc.text(formatStatusLabel(invoice.status), pageWidth - margin - 23, y + 1.2, {
    align: "center",
  });

  // Two-column From Worker / To Employer block
  const colW = (contentWidth - 8) / 2;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(82, 96, 88);
  doc.text("From (Worker)", margin, y);
  doc.text("To (Client / Contractor)", margin + colW + 8, y);

  y += 5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(27, 42, 34);
  doc.text(toWinAnsiSafe(invoice.workerName), margin, y);
  doc.text(toWinAnsiSafe(invoice.employerName), margin + colW + 8, y);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(58, 72, 65);

  const fromLines: string[] = [];
  const tradeCity = [invoice.workerTrade, invoice.workerCity].filter(Boolean).join(", ");
  if (tradeCity) fromLines.push(toWinAnsiSafe(tradeCity));
  if (invoice.workerPhone) fromLines.push(`Phone: ${toWinAnsiSafe(invoice.workerPhone)}`);
  if (invoice.workerUpiId) fromLines.push(`UPI ID: ${toWinAnsiSafe(invoice.workerUpiId)}`);

  const toLines: string[] = [];
  if (invoice.employerDefaultSite) {
    toLines.push(`Site: ${toWinAnsiSafe(invoice.employerDefaultSite)}`);
  }
  if (invoice.employerPhone) {
    toLines.push(`Phone: ${toWinAnsiSafe(invoice.employerPhone)}`);
  }

  let leftY = y + 5;
  for (const line of fromLines) {
    const wrapped = doc.splitTextToSize(line, colW) as string[];
    doc.text(wrapped, margin, leftY);
    leftY += wrapped.length * 4.2;
  }

  let rightY = y + 5;
  for (const line of toLines) {
    const wrapped = doc.splitTextToSize(line, colW) as string[];
    doc.text(wrapped, margin + colW + 8, rightY);
    rightY += wrapped.length * 4.2;
  }

  y = Math.max(leftY, rightY, y + 10) + 5;

  // Compute strict single-page budget for Work Logs table
  const disputeText = invoice.disputeNote
    ? toWinAnsiSafe(`Dispute Note: ${invoice.disputeNote}`)
    : "";
  const disputeLines = disputeText
    ? (doc.splitTextToSize(disputeText, contentWidth - 8) as string[])
    : [];
  const disputeHeight = disputeLines.length > 0 ? disputeLines.length * 4.2 + 8 : 0;
  const bottomSummaryBudget = 44 + disputeHeight;
  const footerReserved = 14;
  const tableHeaderH = 7.5;
  const maxTableEnd = pageHeight - footerReserved - bottomSummaryBudget;

  // Table Header
  doc.setFillColor(232, 239, 234);
  doc.rect(margin, y, contentWidth, tableHeaderH, "F");
  doc.setDrawColor(196, 208, 200);
  doc.line(margin, y, margin + contentWidth, y);
  doc.line(margin, y + tableHeaderH, margin + contentWidth, y + tableHeaderH);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(30, 42, 36);
  doc.text("Date", margin + 2, y + 5);
  doc.text("Work Description", margin + 27, y + 5);
  doc.text("Hrs", margin + 108, y + 5, { align: "right" });
  doc.text("Agreed", margin + 130, y + 5, { align: "right" });
  doc.text("Recd/Adv", margin + 154, y + 5, { align: "right" });
  doc.text("Pending Due", margin + contentWidth - 2, y + 5, { align: "right" });

  y += tableHeaderH;

  const workLogs = invoice.workLogs;
  const compactMode = workLogs.length > 10;
  const rowFontSize = compactMode ? 7.5 : 8.5;
  const compactRowH = 6.2;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(rowFontSize);

  let renderedCount = 0;
  let overflowStartIndex = -1;

  for (let i = 0; i < workLogs.length; i++) {
    const item = workLogs[i];
    const remainingLogs = workLogs.length - i;

    let taskLines = doc.splitTextToSize(toWinAnsiSafe(item.taskSummary), 72) as string[];
    if (compactMode && taskLines.length > 1) {
      taskLines = [`${taskLines[0].slice(0, 48)}...`];
    }
    const rowH = compactMode ? compactRowH : Math.max(7.5, taskLines.length * 4 + 3.2);

    if (y + rowH + (remainingLogs > 1 ? compactRowH : 0) > maxTableEnd) {
      overflowStartIndex = i;
      break;
    }

    doc.setTextColor(30, 42, 36);
    doc.setFont("helvetica", "normal");
    const rowTextY = y + (compactMode ? 4.3 : 4.8);
    doc.text(toWinAnsiSafe(formatDateDisplayIST(item.workDate)), margin + 2, rowTextY);
    doc.text(taskLines, margin + 27, rowTextY);
    doc.text(String(item.hoursWorked), margin + 108, rowTextY, { align: "right" });
    doc.text(formatPdfINR(item.wageAgreed), margin + 130, rowTextY, { align: "right" });
    doc.text(formatPdfINR(item.amountReceived + item.advanceAmount), margin + 154, rowTextY, {
      align: "right",
    });
    doc.setFont("helvetica", "bold");
    doc.text(formatPdfINR(item.pendingAmount), margin + contentWidth - 2, rowTextY, {
      align: "right",
    });

    doc.setDrawColor(225, 232, 227);
    doc.line(margin, y + rowH, margin + contentWidth, y + rowH);
    y += rowH;
    renderedCount++;
  }

  if (overflowStartIndex >= 0) {
    const hidden = workLogs.slice(overflowStartIndex);
    const hiddenPending = hidden.reduce((sum, l) => sum + l.pendingAmount, 0);
    const hiddenAgreed = hidden.reduce((sum, l) => sum + l.wageAgreed, 0);
    doc.setFillColor(246, 244, 238);
    doc.rect(margin, y, contentWidth, compactRowH, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(58, 72, 65);
    doc.text(
      toWinAnsiSafe(
        `+ ${hidden.length} additional work log entries (Agreed: ${formatPdfINR(hiddenAgreed)})`,
      ),
      margin + 2,
      y + 4.3,
    );
    doc.text(formatPdfINR(hiddenPending), margin + contentWidth - 2, y + 4.3, {
      align: "right",
    });
    doc.line(margin, y + compactRowH, margin + contentWidth, y + compactRowH);
    y += compactRowH;
  } else if (renderedCount === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(82, 96, 88);
    doc.text("No itemised work logs attached.", margin + 2, y + 5.5);
    y += 8;
  }

  // Totals Summary Box (stays cleanly on page 1)
  y = Math.max(y + 6, maxTableEnd + 4);
  const summaryW = 86;
  const summaryX = pageWidth - margin - summaryW;

  doc.setFillColor(248, 246, 240);
  doc.setDrawColor(200, 212, 204);
  doc.roundedRect(summaryX, y, summaryW, 27, 2, 2, "FD");

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(58, 72, 65);
  doc.text("Invoice Total", summaryX + 4, y + 7);
  doc.text(formatPdfINR(invoice.totalAmount), summaryX + summaryW - 4, y + 7, { align: "right" });

  doc.text("Paid Amount", summaryX + 4, y + 14);
  doc.text(formatPdfINR(invoice.paidAmount), summaryX + summaryW - 4, y + 14, { align: "right" });

  doc.setDrawColor(200, 212, 204);
  doc.line(summaryX + 4, y + 17.5, summaryX + summaryW - 4, y + 17.5);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(27, 100, 68);
  doc.text("Balance Due", summaryX + 4, y + 23.5);
  doc.text(formatPdfINR(invoice.balanceDue), summaryX + summaryW - 4, y + 23.5, { align: "right" });

  // Dispute note if present
  if (disputeLines.length > 0) {
    const noteY = y + 32;
    doc.setFillColor(250, 242, 236);
    doc.setDrawColor(214, 184, 168);
    doc.roundedRect(margin, noteY, contentWidth, disputeLines.length * 4.2 + 6, 1.5, 1.5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.2);
    doc.setTextColor(130, 52, 28);
    doc.text(disputeLines, margin + 4, noteY + 5);
  }

  // Footer
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(96, 108, 101);
  doc.text(
    "Worker-recorded work ledger via KaamKatha. Does not adjudicate disputes.",
    margin,
    pageHeight - 8,
  );
  doc.text("Page 1 of 1", pageWidth - margin, pageHeight - 8, { align: "right" });

  return new Uint8Array(doc.output("arraybuffer"));
}
