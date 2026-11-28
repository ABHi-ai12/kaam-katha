import { describe, expect, it } from "vitest";
import {
  UNCLEAR_VOICE_MESSAGE,
  matchEmployerByQuery,
  parseHindiNumber,
  parseVoiceText,
  resolveMidSentenceCorrections,
} from "@/lib/parser";

const FIXED_TODAY = "2026-11-28";

describe("parseHindiNumber", () => {
  it("parses Hinglish colloquial numbers and multipliers", () => {
    expect(parseHindiNumber("dedh hazaar")).toBe(1500);
    expect(parseHindiNumber("sava do hazaar")).toBe(2250);
    expect(parseHindiNumber("paanch sau")).toBe(500);
    expect(parseHindiNumber("sava sau")).toBe(125);
    expect(parseHindiNumber("sadhe teen hazaar")).toBe(3500);
    expect(parseHindiNumber("900")).toBe(900);
  });
});

describe("resolveMidSentenceCorrections", () => {
  it("keeps the corrected amount after nahi/sorry markers", () => {
    const resolved = resolveMidSentenceCorrections(
      "Aaj Ramesh ke site pe 800... nahi 900 rupaye bante hain",
    );
    expect(resolved).toContain("900");
    expect(resolved).not.toMatch(/\b800\b/);
  });
});

describe("matchEmployerByQuery", () => {
  it("matches partial case-insensitive contractor queries", () => {
    const employers = [
      { id: "e1", name: "Ramesh Thekedar" },
      { id: "e2", name: "Sharma Builders" },
    ];
    expect(matchEmployerByQuery(employers, "ramesh")?.id).toBe("e1");
    expect(matchEmployerByQuery(employers, "Sharma Builders")?.id).toBe("e2");
    expect(matchEmployerByQuery(employers, "unknown contractor")).toBeNull();
  });
});

describe("parseVoiceText", () => {
  it("parses the Judge Demo Step 1 Hinglish work log accurately", () => {
    const transcript =
      "Aaj Ramesh thekedar ke site pe 8 ghante putty aur primer kiya, 900 rupaye bante hain, 300 advance mila, 150 ka roller liya.";
    const res = parseVoiceText(transcript, FIXED_TODAY);

    expect(res.unclear).toBe(false);
    expect(res.intent).toBe("work_log");
    expect(res.source).toBe("deterministic");
    expect(res.workLog).toBeDefined();

    const log = res.workLog!;
    expect(log.workDate).toBe(FIXED_TODAY);
    expect(log.employerName.toLowerCase()).toContain("ramesh");
    expect(log.hoursWorked).toBe(8);
    expect(log.wageAgreed).toBe(900);
    expect(log.advanceAmount).toBe(300);
    expect(log.materialCost).toBe(150);
    expect(log.deductMaterialRequested).toBe(false);
    expect(log.pendingAmount).toBe(600);
    expect(log.skills.map((s) => s.toLowerCase())).toEqual(
      expect.arrayContaining(["putty", "primer"]),
    );
  });

  it("handles mid-sentence numeric self-corrections", () => {
    const res = parseVoiceText(
      "Aaj Ramesh thekedar ke site pe putty kiya, 800... nahi 900 rupaye bante hain.",
      FIXED_TODAY,
    );
    expect(res.unclear).toBe(false);
    expect(res.workLog?.wageAgreed).toBe(900);
    expect(res.workLog?.pendingAmount).toBe(900);
  });

  it("respects Hinglish negations so denied advances or payments count as zero", () => {
    const res = parseVoiceText(
      "Aaj Suresh ke site pe 900 rupaye ka kaam kiya, 300 advance nahi mila, payment nahi hui.",
      FIXED_TODAY,
    );
    expect(res.unclear).toBe(false);
    expect(res.workLog?.wageAgreed).toBe(900);
    expect(res.workLog?.advanceAmount).toBe(0);
    expect(res.workLog?.amountReceived).toBe(0);
    expect(res.workLog?.pendingAmount).toBe(900);
  });

  it("resolves past-tense kal relative to IST today and flags future/ambiguous kal", () => {
    const pastRes = parseVoiceText(
      "Kal Sharma ji ke site pe 6 ghante wiring kiya, 1000 rupaye bante hain.",
      FIXED_TODAY,
    );
    expect(pastRes.workLog?.workDate).toBe("2026-11-27");

    const ambiguousRes = parseVoiceText("Kal putty ka kaam hai.", FIXED_TODAY);
    expect(ambiguousRes.workLog?.workDate).toBeNull();
    expect(ambiguousRes.ambiguities.length).toBeGreaterThan(0);
  });

  it("detects voice invoice requests with employer query and requested amount", () => {
    const res = parseVoiceText("Ramesh ko ₹2,100 ka bill bhejna hai", FIXED_TODAY);
    expect(res.unclear).toBe(false);
    expect(res.intent).toBe("invoice_request");
    expect(res.invoiceRequest?.requestedAmount).toBe(2100);
    expect(res.invoiceRequest?.employerQuery.toLowerCase()).toContain("ramesh");
  });

  it("rejects empty or unparseable gibberish with the calm clarification prompt", () => {
    const empty = parseVoiceText("   ", FIXED_TODAY);
    expect(empty.unclear).toBe(true);
    expect(empty.message).toBe(UNCLEAR_VOICE_MESSAGE);

    const gibberish = parseVoiceText("uh hmm okay hello", FIXED_TODAY);
    expect(gibberish.unclear).toBe(true);
    expect(gibberish.message).toBe(UNCLEAR_VOICE_MESSAGE);
  });
});
