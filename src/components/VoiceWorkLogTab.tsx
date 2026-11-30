"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Mic,
  ReceiptIndianRupee,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from "lucide-react";
import { computePendingAmount, formatINR } from "@/lib/money";
import { speakText, useVoiceDictation, type VoiceLang } from "@/lib/useVoiceDictation";
import type {
  EmployerDto,
  ParseVoiceResponse,
  ParsedWorkLogDraft,
  WorkLogDto,
  WorkerDto,
} from "@/lib/types";

export interface InvoicePrefill {
  query: string;
  employerId: string | null;
  requestedAmount: number | null;
  workLogIds: string[];
}

interface VoiceWorkLogTabProps {
  worker: WorkerDto;
  employers: EmployerDto[];
  onRecordSaved: (record: WorkLogDto) => Promise<void> | void;
  onOpenBillingPrefill: (prefill: InvoicePrefill) => void;
  onOpenPassport: () => void;
  onAnnounce: (message: string) => void;
}

const SAMPLE_PROMPTS: Array<{ label: string; text: string }> = [
  {
    label: "Demo: ₹900 Putty aur Primer",
    text: "Aaj Ramesh thekedar ke site pe 8 ghante putty aur primer kiya, 900 rupaye bante hain, 300 advance mila, 150 ka roller liya.",
  },
  {
    label: "Demo: ₹1,500 Bijli Wiring",
    text: "Kal Alok Gupta ji ke ghar dedh hazaar mein 2 kamre ki wiring kheenchi, 500 advance mila.",
  },
  {
    label: "Demo: ₹2,250 Flat Paint",
    text: "Aaj Sharma ji ke flat pe sava do hazaar ka exterior paint kiya, 8 ghante kaam hua.",
  },
  {
    label: "Demo: ₹2,100 Bill Request",
    text: "Ramesh ko ₹2,100 ka bill bhejna hai",
  },
  {
    label: "Demo: Unclear Test",
    text: "hmm xyz ???",
  },
];

interface EditableWorkFormState {
  workDate: string;
  suggestedDate: string;
  employerName: string;
  taskSummary: string;
  hoursWorked: string;
  location: string;
  wageAgreed: string;
  amountReceived: string;
  advanceAmount: string;
  materialsNote: string;
  materialCost: string;
  deductMaterial: boolean;
  skillsText: string;
  rawTranscript: string;
}

function toFormState(draft: ParsedWorkLogDraft, rawTranscript: string): EditableWorkFormState {
  return {
    workDate: draft.workDate ?? "",
    suggestedDate: draft.suggestedDate,
    employerName: draft.employerName || "",
    taskSummary: draft.taskSummary || "",
    hoursWorked: draft.hoursWorked != null ? String(draft.hoursWorked) : "8",
    location: draft.location || "",
    wageAgreed: draft.wageAgreed != null ? String(draft.wageAgreed) : "",
    amountReceived: String(draft.amountReceived ?? 0),
    advanceAmount: String(draft.advanceAmount ?? 0),
    materialsNote: draft.materialsNote || "",
    materialCost: String(draft.materialCost ?? 0),
    deductMaterial: Boolean(draft.deductMaterialRequested),
    skillsText: (draft.skills ?? []).join(", "),
    rawTranscript,
  };
}

export function VoiceWorkLogTab({
  worker,
  employers,
  onRecordSaved,
  onOpenBillingPrefill,
  onOpenPassport,
  onAnnounce,
}: VoiceWorkLogTabProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const dateInputRef = useRef<HTMLInputElement>(null);
  const taskInputRef = useRef<HTMLInputElement>(null);
  const wageInputRef = useRef<HTMLInputElement>(null);
  const receivedInputRef = useRef<HTMLInputElement>(null);
  const optionalDetailsRef = useRef<HTMLDetailsElement>(null);

  const workerIdRef = useRef(worker.id);
  const parseRequestIdRef = useRef(0);

  const [voiceLang, setVoiceLang] = useState<VoiceLang>("en-IN");
  const [transcript, setTranscript] = useState("");
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parseResult, setParseResult] = useState<ParseVoiceResponse | null>(null);
  const [formState, setFormState] = useState<EditableWorkFormState | null>(null);

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
  const [attachmentCaption, setAttachmentCaption] = useState("");

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [savedBanner, setSavedBanner] = useState<WorkLogDto | null>(null);

  async function runParse(inputTranscript: string) {
    const reqId = ++parseRequestIdRef.current;
    const activeWorkerId = workerIdRef.current;

    setParsing(true);
    setParseError(null);
    setSavedBanner(null);
    setFieldErrors({});
    setSaveError(null);

    try {
      const response = await fetch("/api/parse-voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript: inputTranscript,
          workerId: activeWorkerId,
        }),
      });
      const data = (await response.json()) as ParseVoiceResponse & { error?: string };
      if (reqId !== parseRequestIdRef.current || activeWorkerId !== workerIdRef.current) {
        return;
      }
      if (!response.ok) {
        throw new Error(data.error || "Kaam samajhne mein dikkat aayi.");
      }
      setParseResult(data);
      if (data.unclear) {
        setFormState(null);
        onAnnounce(data.message || "Awaaz ya text saaf samajh nahi aaya.");
        return;
      }
      if (data.intent === "work_log" && data.workLog) {
        setFormState(toFormState(data.workLog, data.rawTranscript || inputTranscript));
        onAnnounce("Kaam samajh liya gaya. Save karne se pehle check karein.");
      } else if (data.intent === "invoice_request") {
        setFormState(null);
        onAnnounce("Bill bhejne ka request mila. Bill Tab Mein Dekhein dabayein.");
      }
    } catch (err) {
      if (reqId !== parseRequestIdRef.current || activeWorkerId !== workerIdRef.current) {
        return;
      }
      const msg = err instanceof Error ? err.message : "Baat samajh nahi aayi.";
      setParseError(msg);
      onAnnounce(msg);
    } finally {
      if (reqId === parseRequestIdRef.current) {
        setParsing(false);
      }
    }
  }

  const voice = useVoiceDictation({
    lang: voiceLang,
    onTranscriptChange: (text) => {
      setTranscript(text);
      setParseError(null);
      setSavedBanner(null);
    },
    onResultComplete: (finalText) => {
      setTranscript(finalText);
      void runParse(finalText);
    },
  });

  const abortVoice = voice.abort;

  useEffect(() => {
    workerIdRef.current = worker.id;
    parseRequestIdRef.current += 1;
    abortVoice();
    setTranscript("");
    setParseResult(null);
    setFormState(null);
    setParseError(null);
    setSaveError(null);
    setFieldErrors({});
    setSavedBanner(null);
  }, [worker.id, abortVoice]);

  function handleDemoVoice(text: string) {
    voice.abort();
    voice.clearError();
    setTranscript(text);
    setParseError(null);
    setSavedBanner(null);
    onAnnounce("Sample bhar diya gaya aur details nikal rahe hain");
    void runParse(text);
  }

  function handleClear() {
    parseRequestIdRef.current += 1;
    voice.abort();
    voice.clearError();
    setTranscript("");
    setParseResult(null);
    setFormState(null);
    setParseError(null);
    setSaveError(null);
    setFieldErrors({});
    setSavedBanner(null);
    setAttachmentUrl(null);
    setAttachmentCaption("");
    setUploadError(null);
    textareaRef.current?.focus();
  }

  async function handlePhotoUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setUploadingPhoto(true);
    setUploadError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch("/api/uploads", {
        method: "POST",
        body: formData,
      });
      const data = (await response.json()) as { fileUrl?: string; error?: string };
      if (!response.ok || !data.fileUrl) {
        throw new Error(data.error || "Photo upload nahi ho paayi.");
      }
      setAttachmentUrl(data.fileUrl);
      if (!attachmentCaption) {
        setAttachmentCaption(file.name.replace(/\.[^.]+$/, ""));
      }
      onAnnounce("Receipt ya site photo jud gayi");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Photo upload failed.";
      setUploadError(msg);
      onAnnounce(msg);
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleParse(event: React.FormEvent) {
    event.preventDefault();
    voice.abort();
    await runParse(transcript);
  }

  function validateForm(state: EditableWorkFormState): Record<string, string> {
    const errors: Record<string, string> = {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(state.workDate.trim())) {
      errors.workDate = "Tarikh sahi tareeke se chunein.";
    }
    if (state.taskSummary.trim().length < 2) {
      errors.taskSummary = "Kaam ka naam kam se kam 2 akshar ka likhein.";
    }
    const hours = Number(state.hoursWorked || "0");
    if (Number.isNaN(hours) || hours < 0 || hours > 24) {
      errors.hoursWorked = "Ghante 0 se 24 ke beech hone chahiye.";
    }
    const wage = state.wageAgreed.trim() === "" ? NaN : Number(state.wageAgreed);
    if (Number.isNaN(wage) || !Number.isInteger(wage) || wage < 0) {
      errors.wageAgreed = "Tay majdoori poora rupaya mein likhein.";
    }
    const received = Number(state.amountReceived || "0");
    if (Number.isNaN(received) || !Number.isInteger(received) || received < 0) {
      errors.amountReceived = "Mili rashi 0 ya zyada honi chahiye.";
    }
    const advance = Number(state.advanceAmount || "0");
    if (Number.isNaN(advance) || !Number.isInteger(advance) || advance < 0) {
      errors.advanceAmount = "Advance 0 ya zyada hona chahiye.";
    }
    const material = Number(state.materialCost || "0");
    if (Number.isNaN(material) || !Number.isInteger(material) || material < 0) {
      errors.materialCost = "Samaan kharch 0 ya zyada hona chahiye.";
    }
    if (!Number.isNaN(wage) && !Number.isNaN(received) && !Number.isNaN(advance)) {
      if (received + advance > wage) {
        errors.amountReceived = "Mila paisa aur advance tay majdoori se zyada nahi ho sakta.";
      }
    }
    return errors;
  }

  async function handleSaveRecord(event: React.FormEvent) {
    event.preventDefault();
    if (!formState) return;

    const errors = validateForm(formState);
    setFieldErrors(errors);
    setSaveError(null);

    if (Object.keys(errors).length > 0) {
      if ((errors.hoursWorked || errors.materialCost) && optionalDetailsRef.current) {
        optionalDetailsRef.current.open = true;
      }
      if (errors.workDate) dateInputRef.current?.focus();
      else if (errors.taskSummary) taskInputRef.current?.focus();
      else if (errors.wageAgreed) wageInputRef.current?.focus();
      else if (errors.amountReceived) receivedInputRef.current?.focus();
      onAnnounce("Save karne se pehle lal rang wale box check karein.");
      return;
    }

    setSaving(true);
    try {
      const skills = formState.skillsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const response = await fetch("/api/records", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workerId: worker.id,
          workDate: formState.workDate.trim(),
          employerName: formState.employerName.trim() || null,
          taskSummary: formState.taskSummary.trim(),
          skills,
          hoursWorked: Number(formState.hoursWorked || "0"),
          location: formState.location.trim() || null,
          wageAgreed: Number(formState.wageAgreed),
          amountReceived: Number(formState.amountReceived || "0"),
          advanceAmount: Number(formState.advanceAmount || "0"),
          materialCost: Number(formState.materialCost || "0"),
          materialsNote: formState.materialsNote.trim() || null,
          deductMaterial: formState.deductMaterial,
          rawTranscript: formState.rawTranscript.trim(),
          attachmentUrl,
          attachmentCaption: attachmentUrl ? attachmentCaption.trim() || null : null,
        }),
      });
      const payload = (await response.json()) as { record?: WorkLogDto; error?: string } & Partial<WorkLogDto>;
      if (!response.ok) {
        throw new Error(payload.error || "Kaam save nahi ho paaya.");
      }

      const saved = payload.record ?? (payload.id ? (payload as WorkLogDto) : null);
      if (saved) {
        setSavedBanner(saved);
        await onRecordSaved(saved);
      }
      setFormState(null);
      setParseResult(null);
      setTranscript("");
      setAttachmentUrl(null);
      setAttachmentCaption("");
      onAnnounce("Kaam aapke hisaab mein save ho gaya.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Record save nahi ho paaya.";
      setSaveError(msg);
      onAnnounce(msg);
    } finally {
      setSaving(false);
    }
  }

  const agreedVal = formState ? Number(formState.wageAgreed || "0") || 0 : 0;
  const receivedVal = formState ? Number(formState.amountReceived || "0") || 0 : 0;
  const advanceVal = formState ? Number(formState.advanceAmount || "0") || 0 : 0;
  const materialVal = formState ? Number(formState.materialCost || "0") || 0 : 0;

  const livePending = formState
    ? computePendingAmount({
        wageAgreed: agreedVal,
        amountReceived: receivedVal,
        advanceAmount: advanceVal,
        materialCost: materialVal,
        deductMaterial: formState.deductMaterial,
      })
    : 0;

  const stepTwoVisible = Boolean(
    formState || (parseResult?.intent === "invoice_request" && parseResult.invoiceRequest),
  );

  return (
    <section className="section-stack" aria-labelledby="voice-tab-heading">
      <div>
        <h2 id="voice-tab-heading" className="section-head">
          Bol Kar Likhein
        </h2>
        <p className="field-help">
          <strong>{worker.fullName}</strong> ({worker.primaryTrade}) ke liye aaj ka kaam bolein ya
          likhein.
        </p>
      </div>

      <form className="voice-hero" onSubmit={handleParse} noValidate>
        <div className="voice-hero__top">
          <span className="step-tag">Step 1: Kaam bolein ya likhein</span>
          <div className="action-row" role="group" aria-label="Boli chunein">
            <button
              type="button"
              className="pill-btn"
              aria-pressed={voiceLang === "en-IN"}
              onClick={() => setVoiceLang("en-IN")}
            >
              Hinglish
            </button>
            <button
              type="button"
              className="pill-btn"
              aria-pressed={voiceLang === "hi-IN"}
              onClick={() => setVoiceLang("hi-IN")}
            >
              हिन्दी
            </button>
          </div>
        </div>

        <button
          type="button"
          className={`btn voice-mic-btn ${voice.listening ? "btn--recording" : "btn--quiet"}`}
          onClick={() => (voice.listening ? voice.stop() : voice.start())}
          aria-pressed={voice.listening}
        >
          {voice.listening ? (
            <Square size={18} aria-hidden="true" />
          ) : (
            <Mic size={20} aria-hidden="true" />
          )}
          <span>{voice.listening ? "Ruk Kar Samjhein" : "Mic Dabakar Bolein"}</span>
        </button>

        {voice.listening ? (
          <div className="voice-live-line" role="status" aria-live="polite">
            <span className="voice-live-dot" aria-hidden="true" />
            <span>
              Sun rahe hain ({voiceLang === "hi-IN" ? "हिन्दी" : "Hinglish"})… Bolne ke baad Ruk
              Kar Samjhein dabayein.
              {voice.interimText ? ` "${voice.interimText}"` : ""}
            </span>
          </div>
        ) : !voice.supported ? (
          <p className="field-help" role="status">
            Mic ke liye Chrome ya Edge kholein, ya neeche type karein.
          </p>
        ) : (
          <p className="field-help">
            Kiska kaam, kya kaam, aur kitne rupaye tay hue yeh aaraam se bolein.
          </p>
        )}

        {voice.error ? (
          <p className="field-help field-help--error" role="alert">
            {voice.error}
          </p>
        ) : null}

        <div className="field-group">
          <label className="field-label" htmlFor="voice-transcript">
            Bolein ya likhein
          </label>
          <textarea
            id="voice-transcript"
            ref={textareaRef}
            name="transcript"
            className="field-textarea"
            value={transcript}
            onChange={(event) => setTranscript(event.target.value)}
            placeholder="Jaise: Aaj Ramesh site pe 8 ghante putty kiya, 900 tay, 300 advance mila"
          />
          <p className="field-help" id="voice-transcript-help">
            Likha ya bola hua message check karke neeche button dabayein.
          </p>
        </div>

        <div className="action-row">
          <label className="btn btn--quiet" htmlFor="worklog-photo">
            <Camera size={18} aria-hidden="true" />
            <span>{attachmentUrl ? "Photo Badlein" : "Receipt Photo"}</span>
          </label>
          <input
            id="worklog-photo"
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            capture="environment"
            className="visually-hidden"
            onChange={handlePhotoUpload}
          />
          {uploadingPhoto ? (
            <progress className="loading-spinner" aria-label="Photo upload ho raha hai" />
          ) : null}
          {attachmentUrl ? (
            <div className="action-row">
              <img
                src={attachmentUrl}
                alt={attachmentCaption || "Receipt photo"}
                width={48}
                height={48}
                className="thumb-img"
              />
              <button
                type="button"
                className="btn btn--quiet"
                onClick={() => {
                  setAttachmentUrl(null);
                  setAttachmentCaption("");
                }}
              >
                <Trash2 size={16} aria-hidden="true" />
                <span>Hatayein</span>
              </button>
            </div>
          ) : null}
        </div>

        {uploadError ? (
          <p className="field-help field-help--error" role="alert">
            {uploadError}
          </p>
        ) : null}

        <div className="action-row">
          <button
            type="submit"
            className={`btn ${stepTwoVisible ? "btn--quiet" : "btn--primary"}`}
            disabled={parsing}
            aria-busy={parsing}
          >
            {parsing ? (
              <progress className="loading-spinner" aria-label="Details nikal rahe hain" />
            ) : (
              <Sparkles size={18} aria-hidden="true" />
            )}
            <span>{parsing ? "Samajh rahe hain…" : "Aage Badhein / Samjhein"}</span>
          </button>
          {transcript || formState || parseResult ? (
            <button type="button" className="btn btn--quiet" onClick={handleClear}>
              <RotateCcw size={16} aria-hidden="true" />
              <span>Saaf Karein</span>
            </button>
          ) : null}
        </div>
      </form>

      <details className="demo-bar">
        <summary>Demo / Sample try karein</summary>
        <div className="demo-bar__body">
          {SAMPLE_PROMPTS.map((sample) => (
            <button
              key={sample.label}
              type="button"
              className="pill-btn"
              onClick={() => handleDemoVoice(sample.text)}
            >
              {sample.label}
            </button>
          ))}
        </div>
      </details>

      {parseError ? (
        <div className="well-panel--error well-panel" role="alert">
          <p className="field-help--error">{parseError}</p>
        </div>
      ) : null}

      {parseResult?.unclear ? (
        <div className="well-panel--warn well-panel section-stack" role="status">
          <div className="action-row">
            <AlertTriangle size={20} aria-hidden="true" />
            <p>
              <strong>
                {parseResult.message ||
                  "Awaaz ya text saaf samajh nahi aaya. Kripya dobara bolein ya details likhein."}
              </strong>
            </p>
          </div>
          <div className="action-row">
            <button
              type="button"
              className="btn btn--quiet whitespace-nowrap"
              onClick={() => (voice.supported ? voice.start() : textareaRef.current?.focus())}
            >
              <Mic size={16} aria-hidden="true" />
              <span>Dobara Bolein</span>
            </button>
          </div>
        </div>
      ) : null}

      {parseResult?.intent === "invoice_request" && parseResult.invoiceRequest ? (
        <div className="confirm-panel" role="region" aria-labelledby="invoice-intent-head">
          <h3 id="invoice-intent-head" className="sub-head">
            Bill ka request mila
          </h3>
          <div className="transcript-box">
            <span className="field-label">Aapne kya bola</span>
            <p>{parseResult.rawTranscript}</p>
          </div>
          <p>
            Thekedar: <strong>{parseResult.invoiceRequest.employerQuery || "Naam nahi mila"}</strong>
            {parseResult.invoiceRequest.matchedEmployer
              ? ` (${parseResult.invoiceRequest.matchedEmployer.name})`
              : " (Bill tab mein thekedar chunein)"}
          </p>
          <p className="money-figure">
            Bina bill kaam: {parseResult.invoiceRequest.unbilledLogs.length} (Kul:{" "}
            {formatINR(parseResult.invoiceRequest.unbilledTotal)})
            {parseResult.invoiceRequest.requestedAmount != null
              ? `, Manga gaya: ${formatINR(parseResult.invoiceRequest.requestedAmount)}`
              : ""}
          </p>
          {parseResult.invoiceRequest.amountMismatchNote ? (
            <p className="field-help field-help--error">
              {parseResult.invoiceRequest.amountMismatchNote}
            </p>
          ) : null}
          <div className="action-row">
            <button
              type="button"
              className="btn btn--primary whitespace-nowrap"
              onClick={() =>
                onOpenBillingPrefill({
                  query: parseResult.rawTranscript,
                  employerId: parseResult.invoiceRequest?.matchedEmployer?.id ?? null,
                  requestedAmount: parseResult.invoiceRequest?.requestedAmount ?? null,
                  workLogIds: parseResult.invoiceRequest?.unbilledLogs.map((l) => l.id) ?? [],
                })
              }
            >
              <ReceiptIndianRupee size={18} aria-hidden="true" />
              <span>Bill Tab Mein Dekhein</span>
            </button>
          </div>
        </div>
      ) : null}

      {formState ? (
        <form
          className="confirm-panel"
          onSubmit={handleSaveRecord}
          noValidate
          aria-labelledby="confirm-record-heading"
        >
          <span className="step-tag">Step 2: Check aur Save karein</span>
          <div className="ledger-entry__head">
            <h3 id="confirm-record-heading" className="sub-head">
              Is record ko save karein?
            </h3>
            <div className="action-row">
              <button
                type="button"
                className="pill-btn"
                onClick={() =>
                  speakText(
                    `${formState.employerName || "Kaam"}, ${formState.taskSummary}, tay ${formState.wageAgreed || 0} rupaye, advance ${formState.advanceAmount || 0} rupaye, baki ${livePending} rupaye.`,
                    voiceLang,
                  )
                }
              >
                <Volume2 size={15} aria-hidden="true" />
                <span>Sunein</span>
              </button>
              <span className="status-pill">
                {parseResult?.source === "llm" ? "AI se samjha" : "Seedha samjha"}
              </span>
            </div>
          </div>

          {parseResult &&
          (parseResult.ambiguities.length > 0 || parseResult.missingFields.length > 0) ? (
            <div className="well-panel--warn well-panel section-stack" role="status">
              <p>
                <strong>Kripya dhyan dein:</strong>
              </p>
              {parseResult.ambiguities.map((note, idx) => (
                <p key={idx} className="field-help">
                  {note}
                </p>
              ))}
              {parseResult.missingFields.length > 0 ? (
                <p className="field-help">
                  Confirm karein: {parseResult.missingFields.join(", ")}
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="form-grid-2">
            <div className="field-group">
              <label className="field-label" htmlFor="confirm-employer">
                Kiska kaam (Thekedar / Client)
              </label>
              <input
                id="confirm-employer"
                type="text"
                name="employerName"
                list="employer-suggestions"
                className="field-input"
                placeholder="Ramesh Thekedar"
                value={formState.employerName}
                onChange={(event) =>
                  setFormState({ ...formState, employerName: event.target.value })
                }
              />
              <datalist id="employer-suggestions">
                {employers.map((emp) => (
                  <option key={emp.id} value={emp.name} />
                ))}
              </datalist>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="confirm-date">
                Tarikh (Zaroori)
              </label>
              <input
                id="confirm-date"
                ref={dateInputRef}
                type="date"
                name="workDate"
                className="field-input"
                required
                aria-required="true"
                aria-invalid={Boolean(fieldErrors.workDate) || formState.workDate === ""}
                aria-describedby="confirm-date-help"
                value={formState.workDate}
                onChange={(event) => {
                  setFormState({ ...formState, workDate: event.target.value });
                  if (fieldErrors.workDate) {
                    setFieldErrors({ ...fieldErrors, workDate: "" });
                  }
                }}
              />
              <p
                id="confirm-date-help"
                className={
                  fieldErrors.workDate || formState.workDate === ""
                    ? "field-help field-help--error"
                    : "field-help"
                }
              >
                {fieldErrors.workDate ||
                  (formState.workDate === ""
                    ? `Tarikh clear nahi thi (${formState.suggestedDate} chun sakte hain)`
                    : "Kaam ki tarikh")}
              </p>
              {formState.workDate === "" && formState.suggestedDate ? (
                <button
                  type="button"
                  className="btn btn--quiet"
                  onClick={() =>
                    setFormState({ ...formState, workDate: formState.suggestedDate })
                  }
                >
                  {formState.suggestedDate} rakhein
                </button>
              ) : null}
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="confirm-task">
              Kya kaam kiya (Zaroori)
            </label>
            <input
              id="confirm-task"
              ref={taskInputRef}
              type="text"
              name="taskSummary"
              className="field-input"
              required
              minLength={2}
              aria-required="true"
              aria-invalid={Boolean(fieldErrors.taskSummary)}
              aria-describedby="confirm-task-help"
              value={formState.taskSummary}
              onChange={(event) => {
                setFormState({ ...formState, taskSummary: event.target.value });
                if (fieldErrors.taskSummary) {
                  setFieldErrors({ ...fieldErrors, taskSummary: "" });
                }
              }}
            />
            {fieldErrors.taskSummary ? (
              <p id="confirm-task-help" className="field-help field-help--error">
                {fieldErrors.taskSummary}
              </p>
            ) : null}
          </div>

          <div className="form-grid-2">
            <div className="field-group">
              <label className="field-label" htmlFor="confirm-wage">
                Kitne rupaye tay hue (₹)
              </label>
              <input
                id="confirm-wage"
                ref={wageInputRef}
                type="number"
                name="wageAgreed"
                min={0}
                step={1}
                inputMode="numeric"
                required
                aria-required="true"
                aria-invalid={Boolean(fieldErrors.wageAgreed)}
                aria-describedby="confirm-wage-help"
                className="field-input"
                value={formState.wageAgreed}
                onChange={(event) => {
                  setFormState({ ...formState, wageAgreed: event.target.value });
                  if (fieldErrors.wageAgreed) {
                    setFieldErrors({ ...fieldErrors, wageAgreed: "" });
                  }
                }}
              />
              {fieldErrors.wageAgreed ? (
                <p id="confirm-wage-help" className="field-help field-help--error">
                  {fieldErrors.wageAgreed}
                </p>
              ) : null}
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="confirm-advance">
                Advance mila (₹)
              </label>
              <input
                id="confirm-advance"
                type="number"
                name="advanceAmount"
                min={0}
                step={1}
                inputMode="numeric"
                className="field-input"
                aria-invalid={Boolean(fieldErrors.advanceAmount)}
                aria-describedby="confirm-advance-help"
                value={formState.advanceAmount}
                onChange={(event) =>
                  setFormState({ ...formState, advanceAmount: event.target.value })
                }
              />
              {fieldErrors.advanceAmount ? (
                <p id="confirm-advance-help" className="field-help field-help--error">
                  {fieldErrors.advanceAmount}
                </p>
              ) : null}
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="confirm-received">
              Nagad / UPI mila (Advance ke alawa, ₹)
            </label>
            <input
              id="confirm-received"
              ref={receivedInputRef}
              type="number"
              name="amountReceived"
              min={0}
              step={1}
              inputMode="numeric"
              className="field-input"
              aria-invalid={Boolean(fieldErrors.amountReceived)}
              aria-describedby="confirm-received-help"
              value={formState.amountReceived}
              onChange={(event) => {
                setFormState({ ...formState, amountReceived: event.target.value });
                if (fieldErrors.amountReceived) {
                  setFieldErrors({ ...fieldErrors, amountReceived: "" });
                }
              }}
            />
            {fieldErrors.amountReceived ? (
              <p id="confirm-received-help" className="field-help field-help--error">
                {fieldErrors.amountReceived}
              </p>
            ) : null}
          </div>

          <div className="summary-strip" aria-label="Rupaye ka hisaab">
            <div className="summary-strip__row">
              <span className="summary-strip__label">Tay Majdoori</span>
              <span className="summary-strip__value">{formatINR(agreedVal)}</span>
            </div>
            <div className="summary-strip__row">
              <span className="summary-strip__label">Mila + Advance</span>
              <span className="summary-strip__value">{formatINR(receivedVal + advanceVal)}</span>
            </div>
            {materialVal > 0 ? (
              <div className="summary-strip__row">
                <span className="summary-strip__label">
                  Samaan ({formState.deductMaterial ? "Kata" : "Alag"})
                </span>
                <span className="summary-strip__value">{formatINR(materialVal)}</span>
              </div>
            ) : null}
            <div className="summary-strip__row">
              <span className="summary-strip__label">
                <strong>Baki Len-Den</strong>
              </span>
              <span className="hero-balance__stat-value">
                <strong>Baki: {formatINR(livePending)}</strong>
              </span>
            </div>
          </div>

          <details ref={optionalDetailsRef} className="details-box">
            <summary>Aur details dekhein / badlein</summary>
            <div className="details-box__body">
              <div className="transcript-box">
                <span className="field-label">Aapne jo bola (save rahega)</span>
                <p>{formState.rawTranscript}</p>
              </div>

              <div className="form-grid-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="confirm-hours">
                    Kitne ghante
                  </label>
                  <input
                    id="confirm-hours"
                    type="number"
                    name="hoursWorked"
                    min={0}
                    max={24}
                    step={0.5}
                    inputMode="decimal"
                    className="field-input"
                    aria-invalid={Boolean(fieldErrors.hoursWorked)}
                    aria-describedby="confirm-hours-help"
                    value={formState.hoursWorked}
                    onChange={(event) =>
                      setFormState({ ...formState, hoursWorked: event.target.value })
                    }
                  />
                  {fieldErrors.hoursWorked ? (
                    <p id="confirm-hours-help" className="field-help field-help--error">
                      {fieldErrors.hoursWorked}
                    </p>
                  ) : null}
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="confirm-location">
                    Site / Jagah
                  </label>
                  <input
                    id="confirm-location"
                    type="text"
                    name="location"
                    className="field-input"
                    placeholder="Vaishali Nagar Site B"
                    value={formState.location}
                    onChange={(event) =>
                      setFormState({ ...formState, location: event.target.value })
                    }
                  />
                </div>
              </div>

              <div className="form-grid-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="confirm-material-cost">
                    Samaan ka kharch (₹)
                  </label>
                  <input
                    id="confirm-material-cost"
                    type="number"
                    name="materialCost"
                    min={0}
                    step={1}
                    inputMode="numeric"
                    className="field-input"
                    aria-invalid={Boolean(fieldErrors.materialCost)}
                    aria-describedby="confirm-material-help"
                    value={formState.materialCost}
                    onChange={(event) =>
                      setFormState({ ...formState, materialCost: event.target.value })
                    }
                  />
                  {fieldErrors.materialCost ? (
                    <p id="confirm-material-help" className="field-help field-help--error">
                      {fieldErrors.materialCost}
                    </p>
                  ) : null}
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="confirm-materials-note">
                    Samaan ka note
                  </label>
                  <input
                    id="confirm-materials-note"
                    type="text"
                    name="materialsNote"
                    className="field-input"
                    placeholder="Roller, primer, tape"
                    value={formState.materialsNote}
                    onChange={(event) =>
                      setFormState({ ...formState, materialsNote: event.target.value })
                    }
                  />
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="confirm-skills">
                  Hunar Tags
                </label>
                <input
                  id="confirm-skills"
                  type="text"
                  name="skills"
                  className="field-input"
                  placeholder="Putty, Primer, Painting"
                  value={formState.skillsText}
                  onChange={(event) =>
                    setFormState({ ...formState, skillsText: event.target.value })
                  }
                />
              </div>

              <label className="check-row" htmlFor="confirm-deduct-material">
                <input
                  id="confirm-deduct-material"
                  type="checkbox"
                  checked={formState.deductMaterial}
                  onChange={(event) =>
                    setFormState({ ...formState, deductMaterial: event.target.checked })
                  }
                />
                <span>Samaan ka kharch majdoori se kaatein</span>
              </label>
            </div>
          </details>

          {saveError ? (
            <div className="well-panel--error well-panel" role="alert">
              <p className="field-help--error">{saveError}</p>
            </div>
          ) : null}

          <div className="action-row">
            <button type="submit" className="btn btn--primary" disabled={saving} aria-busy={saving}>
              {saving ? (
                <progress className="loading-spinner" aria-label="Save ho raha hai" />
              ) : (
                <Save size={18} aria-hidden="true" />
              )}
              <span>{saving ? "Save ho raha hai…" : "Save Karein"}</span>
            </button>
          </div>
        </form>
      ) : null}

      {savedBanner ? (
        <div className="well-panel--accent well-panel section-stack" role="status">
          <div className="action-row">
            <CheckCircle2 size={20} aria-hidden="true" />
            <p>
              <strong>Record save ho gaya:</strong> {savedBanner.taskSummary} (Baki:{" "}
              <span className="money-figure">{formatINR(savedBanner.pendingAmount)}</span>)
            </p>
          </div>
          <div className="action-row">
            <button
              type="button"
              className="btn btn--quiet whitespace-nowrap"
              onClick={onOpenPassport}
            >
              Mera Hisaab Mein Dekhein
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
