import { z } from "zod";

const ymdRegex = /^\d{4}-\d{2}-\d{2}$/;
const uploadUrlRegex = /^\/api\/uploads\/[a-zA-Z0-9._-]+$/;

export const parseVoiceInputSchema = z.object({
  transcript: z.string().max(4000).optional().default(""),
  workerId: z.string().min(1),
});

export const createRecordSchema = z
  .object({
    workerId: z.string().min(1),
    workDate: z.string().regex(ymdRegex, "Date must be YYYY-MM-DD"),
    employerName: z.string().trim().max(120).optional().nullable(),
    taskSummary: z.string().trim().min(2, "Task description is required").max(500),
    skills: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
    hoursWorked: z.number().min(0).max(24).default(0),
    location: z.string().trim().max(160).optional().nullable(),
    wageAgreed: z.number().int().min(0).max(10_000_000),
    amountReceived: z.number().int().min(0).max(10_000_000).default(0),
    advanceAmount: z.number().int().min(0).max(10_000_000).default(0),
    materialCost: z.number().int().min(0).max(10_000_000).default(0),
    materialsNote: z.string().trim().max(240).optional().nullable(),
    deductMaterial: z.boolean().default(false),
    rawTranscript: z.string().trim().min(1, "Original transcript is required").max(4000),
    attachmentUrl: z.string().regex(uploadUrlRegex).optional().nullable(),
    attachmentCaption: z.string().trim().max(160).optional().nullable(),
  })
  .refine((data) => data.amountReceived + data.advanceAmount <= data.wageAgreed, {
    message: "Amount received plus advance cannot exceed agreed wage.",
    path: ["amountReceived"],
  });

export const updateRecordSchema = z.object({
  workDate: z.string().regex(ymdRegex).optional(),
  employerName: z.string().trim().max(120).optional().nullable(),
  taskSummary: z.string().trim().min(2).max(500).optional(),
  skills: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  hoursWorked: z.number().min(0).max(24).optional(),
  location: z.string().trim().max(160).optional().nullable(),
  wageAgreed: z.number().int().min(0).max(10_000_000).optional(),
  amountReceived: z.number().int().min(0).max(10_000_000).optional(),
  advanceAmount: z.number().int().min(0).max(10_000_000).optional(),
  materialCost: z.number().int().min(0).max(10_000_000).optional(),
  materialsNote: z.string().trim().max(240).optional().nullable(),
  deductMaterial: z.boolean().optional(),
});

export const createInvoiceSchema = z.object({
  workerId: z.string().min(1),
  employerId: z.string().min(1),
  workLogIds: z.array(z.string().min(1)).min(1, "Select at least one unbilled work log."),
  reminderText: z.string().trim().max(600).optional(),
});

export const updateInvoiceSchema = z.object({
  paidAmount: z.number().int().min(0).max(100_000_000).optional(),
  status: z.enum(["unpaid", "partial", "paid", "disputed"]).optional(),
  disputeNote: z.string().trim().max(500).optional().nullable(),
  reminderText: z.string().trim().max(600).optional().nullable(),
  attachmentUrl: z.string().regex(uploadUrlRegex).optional().nullable(),
  attachmentCaption: z.string().trim().max(160).optional().nullable(),
});

export const slugActionSchema = z.object({
  workerId: z.string().min(1),
  action: z.enum(["regenerate", "toggle"]),
  enabled: z.boolean().optional(),
});
