"use client";

import { useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Mic,
  ReceiptIndianRupee,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";
import { computePendingAmount, formatINR } from "@/lib/money";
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
    label: "Ramesh Putty + Roller",
    text: "Aaj Ramesh thekedar ke site pe 8 ghante putty aur primer kiya, 900 rupaye bante hain, 300 advance mila, 150 ka roller liya.",
  },
  {
    label: "Alok Dedh Hazaar",
    text: "Kal Alok Gupta ji ke ghar dedh hazaar mein 2 kamre ki wiring kheenchi, 500 advance mila.",
  },
  {
    label: "Sharma Sava Do Hazaar",
    text: "Aaj Sharma ji ke flat pe sava do hazaar ka exterior paint kiya, 8 ghante kaam hua.",
  },
  {
    label: "Ramesh ₹2,100 Bill",
    text: "Ramesh ko ₹2,100 ka bill bhejna hai",
  },
  {
    label: "Unclear Audio Test",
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

  function handleLoadSample(text: string) {
    setTranscript(text);
    setParseError(null);
    setSavedBanner(null);
    onAnnounce("Sample Hinglish text loaded into box");
    textareaRef.current?.focus();
  }

  function handleClear() {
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
        throw new Error(data.error || "Could not upload image.");
      }
      setAttachmentUrl(data.fileUrl);
      if (!attachmentCaption) {
        setAttachmentCaption(file.name.replace(/\.[^.]+$/, ""));
      }
      onAnnounce("Receipt or site photo attached");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Upload failed.";
      setUploadError(msg);
      onAnnounce(msg);
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleParse(event: React.FormEvent) {
    event.preventDefault();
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
          transcript,
          workerId: worker.id,
        }),
      });
      const data = (await response.json()) as ParseVoiceResponse & { error?: string };
      if (!response.ok) {
        throw new Error(data.error || "Voice parsing failed.");
      }
      setParseResult(data);
      if (data.unclear) {
        setFormState(null);
        onAnnounce(data.message || "Awaaz ya text saaf samajh nahi aaya.");
        return;
      }
      if (data.intent === "work_log" && data.workLog) {
        setFormState(toFormState(data.workLog, data.rawTranscript || transcript));
        onAnnounce("Details parsed. Please verify before saving.");
      } else if (data.intent === "invoice_request") {
        setFormState(null);
        onAnnounce("Invoice request detected. Open Bill and Yaad Dilaayein to confirm.");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not parse input.";
      setParseError(msg);
      onAnnounce(msg);
    } finally {
      setParsing(false);
    }
  }

  function validateForm(state: EditableWorkFormState): Record<string, string> {
    const errors: Record<string, string> = {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(state.workDate.trim())) {
      errors.workDate = "Tarikh YYYY-MM-DD format mein confirm karein.";
    }
    if (state.taskSummary.trim().length < 2) {
      errors.taskSummary = "Kaam ka vivaran kam se kam 2 akshar ka likhein.";
    }
    const hours = Number(state.hoursWorked || "0");
    if (Number.isNaN(hours) || hours < 0 || hours > 24) {
      errors.hoursWorked = "Hours 0 se 24 ke beech hone chahiye.";
    }
    const wage = state.wageAgreed.trim() === "" ? NaN : Number(state.wageAgreed);
    if (Number.isNaN(wage) || !Number.isInteger(wage) || wage < 0) {
      errors.wageAgreed = "Tay majdoori poora rupaya (integer) mein likhein.";
    }
    const received = Number(state.amountReceived || "0");
    if (Number.isNaN(received) || !Number.isInteger(received) || received < 0) {
      errors.amountReceived = "Mili rashi 0 ya zyada integer honi chahiye.";
    }
    const advance = Number(state.advanceAmount || "0");
    if (Number.isNaN(advance) || !Number.isInteger(advance) || advance < 0) {
      errors.advanceAmount = "Advance 0 ya zyada integer hona chahiye.";
    }
    const material = Number(state.materialCost || "0");
    if (Number.isNaN(material) || !Number.isInteger(material) || material < 0) {
      errors.materialCost = "Material kharch 0 ya zyada integer hona chahiye.";
    }
    if (!Number.isNaN(wage) && !Number.isNaN(received) && !Number.isNaN(advance)) {
      if (received + advance > wage) {
        errors.amountReceived = "Mili rashi aur advance milakar tay majdoori se zyada nahi ho sakti.";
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
      if (errors.workDate) dateInputRef.current?.focus();
      else if (errors.taskSummary) taskInputRef.current?.focus();
      else if (errors.wageAgreed) wageInputRef.current?.focus();
      else if (errors.amountReceived) receivedInputRef.current?.focus();
      onAnnounce("Please fix highlighted fields before saving.");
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
        throw new Error(payload.error || "Could not save work record.");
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
      onAnnounce("Work record saved permanently to Work Passport.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save work record.";
      setSaveError(msg);
      onAnnounce(msg);
    } finally {
      setSaving(false);
    }
  }

  const livePending = formState
    ? computePendingAmount({
        wageAgreed: Number(formState.wageAgreed || "0") || 0,
        amountReceived: Number(formState.amountReceived || "0") || 0,
        advanceAmount: Number(formState.advanceAmount || "0") || 0,
        materialCost: Number(formState.materialCost || "0") || 0,
        deductMaterial: formState.deductMaterial,
      })
    : 0;

  return (
    <section className="section-stack" aria-labelledby="voice-tab-heading">
      <h2 id="voice-tab-heading" className="section-head">
        Bol Kar Likhein
      </h2>

      <div className="well-panel--accent well-panel section-stack">
        <div className="action-row">
          <Mic size={20} aria-hidden="true" />
          <p>
            <strong>Wispr Flow se dictate karein ya yahan type karein</strong>
          </p>
        </div>
        <p className="field-help">
          Active worker: <strong>{worker.fullName}</strong> ({worker.primaryTrade})
        </p>
      </div>

      <div className="section-stack">
        <p className="field-label">Load Sample Hinglish Phrase</p>
        <div className="action-row">
          {SAMPLE_PROMPTS.map((sample) => (
            <button
              key={sample.label}
              type="button"
              className="pill-btn"
              onClick={() => handleLoadSample(sample.text)}
            >
              {sample.label}
            </button>
          ))}
        </div>
      </div>

      <form className="section-stack" onSubmit={handleParse} noValidate>
        <div className="field-group">
          <label className="field-label" htmlFor="voice-transcript">
            Kaam ki detail bolein ya likhein
          </label>
          <textarea
            id="voice-transcript"
            ref={textareaRef}
            name="transcript"
            className="field-textarea"
            value={transcript}
            onChange={(event) => setTranscript(event.target.value)}
            placeholder="08 ghante putty kiya, 900 rupaye tay, 300 advance mila"
          />
          <p className="field-help" id="voice-transcript-help">
            Hindi, Hinglish, ya English mein client, kaam, ghante, majdoori, advance aur material
            likhein.
          </p>
        </div>

        <div className="action-row">
          <label className="btn btn--quiet" htmlFor="worklog-photo">
            <Camera size={18} aria-hidden="true" />
            <span>{attachmentUrl ? "Change Site / Receipt Photo" : "Add Site / Receipt Photo"}</span>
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
            <progress className="loading-spinner" aria-label="Uploading photo" />
          ) : null}
          {attachmentUrl ? (
            <div className="action-row">
              <img
                src={attachmentUrl}
                alt={attachmentCaption || "Uploaded receipt preview"}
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
                <span>Remove Photo</span>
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
            className="btn btn--primary"
            disabled={parsing}
            aria-busy={parsing}
          >
            {parsing ? (
              <progress className="loading-spinner" aria-label="Parsing text" />
            ) : (
              <Mic size={18} aria-hidden="true" />
            )}
            <span>{parsing ? "Samajh rahe hain…" : "Samjhein / Parse Karein"}</span>
          </button>
          <button type="button" className="btn btn--quiet" onClick={handleClear}>
            <RotateCcw size={16} aria-hidden="true" />
            <span>Clear</span>
          </button>
        </div>
      </form>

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
                  "Awaaz ya text saaf samajh nahi aaya. Kripya dobara boliye ya details type karein."}
              </strong>
            </p>
          </div>
          <div className="action-row">
            <button
              type="button"
              className="btn btn--quiet whitespace-nowrap"
              onClick={() => textareaRef.current?.focus()}
            >
              Dobara Bol / Type Karein
            </button>
          </div>
        </div>
      ) : null}

      {parseResult?.intent === "invoice_request" && parseResult.invoiceRequest ? (
        <div className="confirm-panel" role="region" aria-labelledby="invoice-intent-head">
          <h3 id="invoice-intent-head" className="sub-head">
            Bill / Invoice Request Detected
          </h3>
          <div className="transcript-box">
            <span className="field-label">Original Transcript</span>
            <p>{parseResult.rawTranscript}</p>
          </div>
          <p>
            Employer query: <strong>{parseResult.invoiceRequest.employerQuery || "Not named"}</strong>
            {parseResult.invoiceRequest.matchedEmployer
              ? ` (Matched: ${parseResult.invoiceRequest.matchedEmployer.name})`
              : " (Please choose employer in Bill tab)"}
          </p>
          <p className="money-figure">
            Unbilled logs matched: {parseResult.invoiceRequest.unbilledLogs.length} (Total:{" "}
            {formatINR(parseResult.invoiceRequest.unbilledTotal)})
            {parseResult.invoiceRequest.requestedAmount != null
              ? `, Requested: ${formatINR(parseResult.invoiceRequest.requestedAmount)}`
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
              <span>Bill Tab Kholein</span>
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
          <div className="ledger-entry__head">
            <h3 id="confirm-record-heading" className="sub-head">
              Is record ko save karein?
            </h3>
            <span className="status-pill">
              {parseResult?.source === "llm" ? "AI assisted parse" : "Deterministic parse"}
            </span>
          </div>

          <div className="transcript-box">
            <span className="field-label">Original Transcript (Always Preserved)</span>
            <p>{formState.rawTranscript}</p>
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
                  Missing fields to confirm: {parseResult.missingFields.join(", ")}
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="form-grid-2">
            <div className="field-group">
              <label className="field-label" htmlFor="confirm-date">
                Kaam ki Tarikh (Required)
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
                    ? `Date clear nahi thi; confirm karein (suggested: ${formState.suggestedDate})`
                    : "Confirmed work date (IST)")}
              </p>
              {formState.workDate === "" && formState.suggestedDate ? (
                <button
                  type="button"
                  className="btn btn--quiet"
                  onClick={() =>
                    setFormState({ ...formState, workDate: formState.suggestedDate })
                  }
                >
                  Use Suggested Date ({formState.suggestedDate})
                </button>
              ) : null}
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="confirm-employer">
                Thekedar / Client Name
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
              <p className="field-help">Existing ya naya client naam likhein.</p>
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="confirm-task">
              Kaam ka Vivaran / Task Summary (Required)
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
            <p
              id="confirm-task-help"
              className={fieldErrors.taskSummary ? "field-help field-help--error" : "field-help"}
            >
              {fieldErrors.taskSummary || "Clear short description for your Work Passport."}
            </p>
          </div>

          <div className="form-grid-2">
            <div className="field-group">
              <label className="field-label" htmlFor="confirm-hours">
                Hours Worked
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
              <p
                id="confirm-hours-help"
                className={fieldErrors.hoursWorked ? "field-help field-help--error" : "field-help"}
              >
                {fieldErrors.hoursWorked || "0 se 24 ghante."}
              </p>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="confirm-location">
                Site / Location
              </label>
              <input
                id="confirm-location"
                type="text"
                name="location"
                className="field-input"
                placeholder="Vaishali Nagar Site B"
                value={formState.location}
                onChange={(event) => setFormState({ ...formState, location: event.target.value })}
              />
              <p className="field-help">Optional site ya area naam.</p>
            </div>
          </div>

          <div className="form-grid-2">
            <div className="field-group">
              <label className="field-label" htmlFor="confirm-wage">
                Agreed Wage (₹, Required)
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
              <p
                id="confirm-wage-help"
                className={fieldErrors.wageAgreed ? "field-help field-help--error" : "field-help"}
              >
                {fieldErrors.wageAgreed || "Kul tay majdoori (rupaye mein)."}
              </p>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="confirm-advance">
                Advance Mila (₹)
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
              <p
                id="confirm-advance-help"
                className={fieldErrors.advanceAmount ? "field-help field-help--error" : "field-help"}
              >
                {fieldErrors.advanceAmount || "Advance rashi jo tay majdoori mein se kam hogi."}
              </p>
            </div>
          </div>

          <div className="form-grid-2">
            <div className="field-group">
              <label className="field-label" htmlFor="confirm-received">
                Direct Payment Received (₹)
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
              <p
                id="confirm-received-help"
                className={
                  fieldErrors.amountReceived ? "field-help field-help--error" : "field-help"
                }
              >
                {fieldErrors.amountReceived || "Advance ke alawa mili nagad ya UPI rashi."}
              </p>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="confirm-material-cost">
                Material Cost (₹)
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
              <p
                id="confirm-material-help"
                className={fieldErrors.materialCost ? "field-help field-help--error" : "field-help"}
              >
                {fieldErrors.materialCost || "Samaan/petrol kharch alag record hota hai."}
              </p>
            </div>
          </div>

          <div className="form-grid-2">
            <div className="field-group">
              <label className="field-label" htmlFor="confirm-materials-note">
                Materials Note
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
              <p className="field-help">Samaan ka naam ya note.</p>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="confirm-skills">
                Skills Tags (comma separated)
              </label>
              <input
                id="confirm-skills"
                type="text"
                name="skills"
                className="field-input"
                placeholder="Putty, Primer, Interior Painting"
                value={formState.skillsText}
                onChange={(event) =>
                  setFormState({ ...formState, skillsText: event.target.value })
                }
              />
              <p className="field-help">Work Passport mein yeh skills dikhenge.</p>
            </div>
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
            <span>
              Material cost majdoori se kaatna hai (deduct from wages). Default OFF hai taaki
              material alag track rahe.
            </span>
          </label>

          <div className="well-panel">
            <div className="money-grid">
              <div className="money-cell">
                <span className="money-cell__label">Agreed Wage</span>
                <span className="money-figure">
                  {formatINR(Number(formState.wageAgreed || "0") || 0)}
                </span>
              </div>
              <div className="money-cell">
                <span className="money-cell__label">Received</span>
                <span className="money-figure">
                  {formatINR(Number(formState.amountReceived || "0") || 0)}
                </span>
              </div>
              <div className="money-cell">
                <span className="money-cell__label">Advance</span>
                <span className="money-figure">
                  {formatINR(Number(formState.advanceAmount || "0") || 0)}
                </span>
              </div>
              <div className="money-cell">
                <span className="money-cell__label">
                  Material ({formState.deductMaterial ? "Deducted" : "Separate"})
                </span>
                <span className="money-figure">
                  {formatINR(Number(formState.materialCost || "0") || 0)}
                </span>
              </div>
              <div className="money-cell">
                <span className="money-cell__label">Pending Dues</span>
                <span className="money-figure">
                  <strong>{formatINR(livePending)}</strong>
                </span>
              </div>
            </div>
          </div>

          {saveError ? (
            <div className="well-panel--error well-panel" role="alert">
              <p className="field-help--error">{saveError}</p>
            </div>
          ) : null}

          <div className="action-row">
            <button type="submit" className="btn btn--primary" disabled={saving} aria-busy={saving}>
              {saving ? (
                <progress className="loading-spinner" aria-label="Saving record" />
              ) : (
                <Save size={18} aria-hidden="true" />
              )}
              <span>{saving ? "Saving…" : "Save Record"}</span>
            </button>
          </div>
        </form>
      ) : null}

      {savedBanner ? (
        <div className="well-panel--accent well-panel section-stack" role="status">
          <div className="action-row">
            <CheckCircle2 size={20} aria-hidden="true" />
            <p>
              <strong>Record saved:</strong> {savedBanner.taskSummary} (Pending:{" "}
              <span className="money-figure">{formatINR(savedBanner.pendingAmount)}</span>)
            </p>
          </div>
          <div className="action-row">
            <button
              type="button"
              className="btn btn--quiet whitespace-nowrap"
              onClick={onOpenPassport}
            >
              Kaam Passport Dekhein
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
