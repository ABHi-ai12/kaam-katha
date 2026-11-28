import { NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/bootstrap";
import { getReadyPrisma } from "@/lib/db";
import { toInvoiceDto } from "@/lib/dto";
import type { InvoiceStatus } from "@/lib/types";
import { updateInvoiceSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

class InvoicePatchError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  await ensureSeeded();
  const prisma = await getReadyPrisma();
  const { id } = await context.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = updateInvoiceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed." },
      { status: 400 },
    );
  }

  const data = parsed.data;

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.invoice.findUnique({
        where: { id },
        include: {
          employer: true,
          workLogs: { orderBy: [{ workDate: "desc" }, { recordedAt: "desc" }] },
          attachments: true,
        },
      });

      if (!existing) {
        throw new InvoicePatchError(404, "Invoice not found.");
      }

      const nextPaidAmount = data.paidAmount ?? existing.paidAmount;
      if (nextPaidAmount < 0 || nextPaidAmount > existing.totalAmount) {
        throw new InvoicePatchError(
          400,
          `Paid amount 0 se kul rashi (₹${existing.totalAmount.toLocaleString("en-IN")}) ke beech hona chahiye.`,
        );
      }

      const nextDisputeNote =
        data.disputeNote !== undefined ? data.disputeNote?.trim() || null : existing.disputeNote;

      let nextStatus: InvoiceStatus;
      if (data.status !== undefined) {
        if (data.status === "paid" && nextPaidAmount !== existing.totalAmount) {
          throw new InvoicePatchError(
            400,
            "Poori rashi milne par hi status 'Paid' set kiya ja sakta hai.",
          );
        }
        if (
          data.status === "partial" &&
          (nextPaidAmount <= 0 || nextPaidAmount >= existing.totalAmount)
        ) {
          throw new InvoicePatchError(
            400,
            "Partial status tabhi valid hai jab paid amount 0 se zyada aur kul rashi se kam ho.",
          );
        }
        if (data.status === "unpaid" && nextPaidAmount !== 0) {
          throw new InvoicePatchError(
            400,
            "Unpaid status tabhi valid hai jab paid amount 0 ho.",
          );
        }
        if (
          data.status === "disputed" &&
          !nextDisputeNote &&
          !data.attachmentUrl &&
          existing.attachments.length === 0
        ) {
          throw new InvoicePatchError(
            400,
            "Dispute mark karne ke liye kaaran (dispute note) ya photo zaroori hai.",
          );
        }
        nextStatus = data.status;
      } else if (data.paidAmount !== undefined) {
        if (nextPaidAmount === 0) {
          nextStatus = "unpaid";
        } else if (nextPaidAmount === existing.totalAmount) {
          nextStatus = "paid";
        } else {
          nextStatus = "partial";
        }
      } else {
        nextStatus = existing.status as InvoiceStatus;
      }

      const nextBalanceDue = Math.max(0, existing.totalAmount - nextPaidAmount);
      let nextReminderText = existing.reminderText;
      if (data.reminderText !== undefined) {
        nextReminderText = data.reminderText?.trim() || null;
      } else if (data.paidAmount !== undefined) {
        nextReminderText =
          nextStatus === "paid"
            ? `Namaste ${existing.employer.name} ji, aapke kaam ke ₹${existing.totalAmount.toLocaleString("en-IN")} rupaye ka bill clear ho chuka hai. Dhanyavaad.`
            : `Namaste ${existing.employer.name} ji, aapke kaam ke ₹${nextBalanceDue.toLocaleString("en-IN")} rupaye baki hain. Kripya suvidha ke anusaar payment kar dein. Dhanyavaad.`;
      }

      if (data.attachmentUrl) {
        await tx.attachment.create({
          data: {
            invoiceId: existing.id,
            fileUrl: data.attachmentUrl,
            caption: data.attachmentCaption?.trim() || null,
          },
        });
      }

      return tx.invoice.update({
        where: { id: existing.id },
        data: {
          paidAmount: nextPaidAmount,
          status: nextStatus,
          disputeNote: nextDisputeNote,
          reminderText: nextReminderText,
        },
        include: {
          employer: true,
          workLogs: { orderBy: [{ workDate: "desc" }, { recordedAt: "desc" }] },
          attachments: true,
        },
      });
    });

    return NextResponse.json({ invoice: toInvoiceDto(updated) }, { status: 200 });
  } catch (err) {
    if (err instanceof InvoicePatchError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
