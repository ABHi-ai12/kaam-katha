import { z } from "zod";
import { computePendingAmount, getTodayIST } from "./money";
import { parseVoiceText, UNCLEAR_VOICE_MESSAGE } from "./parser";
import type { ParseVoiceResponse } from "./types";

// Server-only optional LLM extraction adapter; deterministic parser is always the fallback.

const llmOutputSchema = z.object({
  unclear: z.boolean().default(false),
  intent: z.enum(["work_log", "invoice_request"]),
  missingFields: z.array(z.string()).default([]),
  ambiguities: z.array(z.string()).default([]),
  workLog: z
    .object({
      workDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
      employerName: z.string().default(""),
      taskSummary: z.string().default(""),
      skills: z.array(z.string()).default([]),
      hoursWorked: z.number().min(0).max(24).nullable(),
      wageAgreed: z.number().int().min(0).nullable(),
      amountReceived: z.number().int().min(0).default(0),
      advanceAmount: z.number().int().min(0).default(0),
      materialCost: z.number().int().min(0).default(0),
      materialsNote: z.string().default(""),
      location: z.string().default(""),
      deductMaterialRequested: z.boolean().default(false),
    })
    .optional(),
  invoiceRequest: z
    .object({
      employerQuery: z.string().default(""),
      requestedAmount: z.number().int().min(0).nullable(),
    })
    .optional(),
});

export async function extractWithLlmOrFallback(
  transcript: string,
  todayIST: string = getTodayIST(),
): Promise<ParseVoiceResponse> {
  const deterministic = parseVoiceText(transcript, todayIST);
  const apiKey = process.env.OPENAI_API_KEY?.trim();

  if (!apiKey || deterministic.unclear) {
    return deterministic;
  }

  const baseUrl = (process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1").replace(
    /\/+$/,
    "",
  );
  const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";

  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              `Extract Hinglish informal work ledger JSON. Today in IST is ${todayIST}. ` +
              `Return JSON matching { unclear, intent: "work_log"|"invoice_request", missingFields: string[], ambiguities: string[], ` +
              `workLog?: { workDate: "YYYY-MM-DD"|null, employerName, taskSummary, skills: string[], hoursWorked: number|null, wageAgreed: number|null, amountReceived: number, advanceAmount: number, materialCost: number, materialsNote, location, deductMaterialRequested: boolean }, ` +
              `invoiceRequest?: { employerQuery, requestedAmount: number|null } }. ` +
              `Never invent dates when omitted or ambiguous ("kal" without past tense -> workDate null). Never double-deduct materials unless explicitly requested.`,
          },
          { role: "user", content: transcript.trim() },
        ],
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      return deterministic;
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = payload.choices?.[0]?.message?.content;
    if (!rawContent) {
      return deterministic;
    }

    const parsed = llmOutputSchema.safeParse(JSON.parse(rawContent));
    if (!parsed.success) {
      return deterministic;
    }

    const data = parsed.data;
    if (data.unclear) {
      return {
        ...deterministic,
        unclear: true,
        message: UNCLEAR_VOICE_MESSAGE,
        source: "llm",
      };
    }

    if (data.intent === "invoice_request" && data.invoiceRequest) {
      return {
        unclear: false,
        intent: "invoice_request",
        source: "llm",
        rawTranscript: transcript.trim(),
        missingFields: data.missingFields,
        ambiguities: data.ambiguities,
        invoiceRequest: {
          employerQuery: data.invoiceRequest.employerQuery,
          requestedAmount: data.invoiceRequest.requestedAmount,
          matchedEmployer: null,
          unbilledLogs: [],
          unbilledTotal: 0,
          amountMismatchNote: null,
        },
      };
    }

    if (data.intent === "work_log" && data.workLog) {
      // Preserve cautious deterministic date ambiguity when LLM guessed a missing/ambiguous date.
      const safeWorkDate =
        deterministic.workLog?.workDate === null ? null : data.workLog.workDate;
      const mergedMissing = Array.from(
        new Set([...data.missingFields, ...(deterministic.missingFields ?? [])]),
      );
      const mergedAmbiguities = Array.from(
        new Set([...data.ambiguities, ...(deterministic.ambiguities ?? [])]),
      );

      const pendingAmount = computePendingAmount({
        wageAgreed: data.workLog.wageAgreed ?? 0,
        amountReceived: data.workLog.amountReceived,
        advanceAmount: data.workLog.advanceAmount,
        materialCost: data.workLog.materialCost,
        deductMaterial: data.workLog.deductMaterialRequested,
      });

      return {
        unclear: false,
        intent: "work_log",
        source: "llm",
        rawTranscript: transcript.trim(),
        missingFields: mergedMissing,
        ambiguities: mergedAmbiguities,
        workLog: {
          ...data.workLog,
          workDate: safeWorkDate,
          suggestedDate: todayIST,
          pendingAmount,
        },
      };
    }

    return deterministic;
  } catch {
    return deterministic;
  }
}
