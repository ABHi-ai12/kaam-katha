"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Download,
  Lock,
  MessageCircle,
  Mic,
  ReceiptIndianRupee,
  Search,
  Square,
  X,
} from "lucide-react";
import { formatDateDisplayIST, formatINR } from "@/lib/money";
import { useVoiceDictation } from "@/lib/useVoiceDictation";
import type {
  EmployerDto,
  InvoiceDto,
  InvoiceStatus,
  PaginatedResponse,
  ParseVoiceResponse,
  WorkLogDto,
  WorkerDto,
} from "@/lib/types";
import type { InvoicePrefill } from "./VoiceWorkLogTab";

interface InvoiceReminderTabProps {
  worker: WorkerDto;
  employers: EmployerDto[];
  initialUnbilledLogs: WorkLogDto[];
  initialAllLogs: WorkLogDto[];
  initialInvoices: InvoiceDto[];
  initialNextCursor: string | null;
  initialHasMore: boolean;
  prefill: InvoicePrefill | null;
  onConsumePrefill: () => void;
  onDataChanged: () => Promise<void> | void;
  onAnnounce: (message: string) => void;
}

const STATUS_FILTERS: Array<{ id: "all" | InvoiceStatus; label: string }> = [
  { id: "all", label: "Sabhi" },
  { id: "unpaid", label: "Baki" },
  { id: "partial", label: "Aadha Mila" },
  { id: "paid", label: "Poora Mila" },
  { id: "disputed", label: "Vivad" },
];

function statusLabel(status: InvoiceStatus): string {
  switch (status) {
    case "paid":
      return "Poora Mila";
    case "partial":
      return "Aadha Mila";
    case "disputed":
      return "Vivad";
    default:
      return "Baki";
  }
}

export function InvoiceReminderTab({
  worker,
  employers,
  initialUnbilledLogs,
  initialAllLogs,
  initialInvoices,
  initialNextCursor,
  initialHasMore,
  prefill,
  onConsumePrefill,
  onDataChanged,
  onAnnounce,
}: InvoiceReminderTabProps) {
  const modalRef = useRef<HTMLDialogElement>(null);
  const workerIdRef = useRef(worker.id);
  const matchRequestIdRef = useRef(0);

  const [voiceInput, setVoiceInput] = useState("");
  const [matchingVoice, setMatchingVoice] = useState(false);
  const [voiceMatchInfo, setVoiceMatchInfo] = useState<string | null>(null);
  const [voiceMismatchNote, setVoiceMismatchNote] = useState<string | null>(null);

  const [selectedEmployerId, setSelectedEmployerId] = useState<string>(employers[0]?.id ?? "");
  const [selectedLogIds, setSelectedLogIds] = useState<string[]>([]);
  const [customReminderText, setCustomReminderText] = useState("");
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [generatedSuccess, setGeneratedSuccess] = useState<InvoiceDto | null>(null);

  const [statusFilter, setStatusFilter] = useState<"all" | InvoiceStatus>("all");
  const [invoices, setInvoices] = useState<InvoiceDto[]>(initialInvoices);
  const [nextCursor, setNextCursor] = useState<string | null>(initialNextCursor);
  const [hasMore, setHasMore] = useState<boolean>(initialHasMore);
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [invoicesError, setInvoicesError] = useState<string | null>(null);

  // Payment / Dispute Modal State (strictly server-confirmed)
  const [activeModalInvoice, setActiveModalInvoice] = useState<InvoiceDto | null>(null);
  const [modalMode, setModalMode] = useState<"payment" | "dispute">("payment");
  const [paidAmountInput, setPaidAmountInput] = useState("");
  const [disputeNoteInput, setDisputeNoteInput] = useState("");
  const [disputeAttachmentUrl, setDisputeAttachmentUrl] = useState<string | null>(null);
  const [uploadingProof, setUploadingProof] = useState(false);
  const [modalBusy, setModalBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    if (statusFilter === "all") {
      setInvoices(initialInvoices);
      setNextCursor(initialNextCursor);
      setHasMore(initialHasMore);
    }
  }, [worker.id, initialInvoices, initialNextCursor, initialHasMore, statusFilter]);

  const billVoice = useVoiceDictation({
    lang: "en-IN",
    onTranscriptChange: (text) => setVoiceInput(text),
    onResultComplete: (finalText) => {
      setVoiceInput(finalText);
      void runVoiceMatch(finalText);
    },
  });

  const abortBillVoice = billVoice.abort;

  useEffect(() => {
    workerIdRef.current = worker.id;
    matchRequestIdRef.current += 1;
    abortBillVoice();
    setSelectedEmployerId(employers[0]?.id ?? "");
    setSelectedLogIds([]);
    setCustomReminderText("");
    setGenerateError(null);
    setGeneratedSuccess(null);
    setVoiceMatchInfo(null);
    setVoiceMismatchNote(null);
    setStatusFilter("all");
  }, [worker.id, employers, abortBillVoice]);

  // Consume 1-tap handoff from Kaam Likhein tab.
  useEffect(() => {
    if (!prefill) return;
    setVoiceInput(prefill.query);
    if (prefill.employerId) {
      setSelectedEmployerId(prefill.employerId);
    }
    if (prefill.workLogIds.length > 0) {
      setSelectedLogIds(prefill.workLogIds);
    }
    setVoiceMatchInfo(
      `Voice request se ${prefill.workLogIds.length} bina bill wale kaam load ho gaye.`,
    );
    onConsumePrefill();
  }, [prefill, onConsumePrefill]);

  useEffect(() => {
    const dialog = modalRef.current;
    if (!dialog) return;
    if (activeModalInvoice) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [activeModalInvoice]);

  const unbilledForEmployer = useMemo(
    () =>
      initialUnbilledLogs.filter(
        (log) =>
          (!selectedEmployerId || log.employerId === selectedEmployerId) &&
          log.invoiceId === null,
      ),
    [initialUnbilledLogs, selectedEmployerId],
  );

  const alreadyInvoicedForEmployer = useMemo(
    () =>
      initialAllLogs.filter(
        (log) =>
          (!selectedEmployerId || log.employerId === selectedEmployerId) &&
          log.invoiceId !== null,
      ),
    [initialAllLogs, selectedEmployerId],
  );

  const selectedLogs = useMemo(
    () => unbilledForEmployer.filter((log) => selectedLogIds.includes(log.id)),
    [unbilledForEmployer, selectedLogIds],
  );

  const selectedTotal = useMemo(
    () => selectedLogs.reduce((sum, log) => sum + log.pendingAmount, 0),
    [selectedLogs],
  );

  const selectedEmployer = useMemo(
    () => employers.find((emp) => emp.id === selectedEmployerId) ?? null,
    [employers, selectedEmployerId],
  );

  // Keep default Hinglish reminder updated when selection changes (unless user typed custom note).
  const defaultReminderText = useMemo(() => {
    const name = selectedEmployer?.name || "Thekedar";
    return `Namaste ${name} ji, aapke kaam ke ₹${selectedTotal.toLocaleString("en-IN")} rupaye baki hain. Kripya suvidha ke anusaar payment kar dein. Dhanyavaad.`;
  }, [selectedEmployer, selectedTotal]);

  async function runVoiceMatch(inputText: string) {
    const reqId = ++matchRequestIdRef.current;
    const activeWorkerId = workerIdRef.current;

    setMatchingVoice(true);
    setVoiceMatchInfo(null);
    setVoiceMismatchNote(null);
    setGenerateError(null);

    try {
      const response = await fetch("/api/parse-voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript: inputText,
          workerId: activeWorkerId,
        }),
      });
      const data = (await response.json()) as ParseVoiceResponse & { error?: string };
      if (reqId !== matchRequestIdRef.current || activeWorkerId !== workerIdRef.current) {
        return;
      }
      if (!response.ok) {
        throw new Error(data.error || "Bill request match nahi ho paaya.");
      }
      if (data.unclear) {
        setVoiceMismatchNote(data.message || "Request samajh nahi aaya.");
        return;
      }

      if (data.intent === "invoice_request" && data.invoiceRequest) {
        const req = data.invoiceRequest;
        if (req.matchedEmployer) {
          setSelectedEmployerId(req.matchedEmployer.id);
        }
        const selectableIds = req.unbilledLogs
          .filter((l) => l.pendingAmount > 0 && l.invoiceId === null)
          .map((l) => l.id);
        setSelectedLogIds(selectableIds);
        setVoiceMatchInfo(
          req.matchedEmployer
            ? `${req.matchedEmployer.name} ke liye ${selectableIds.length} bina bill wale kaam mile (kul ${formatINR(req.unbilledTotal)}).`
            : `${req.employerQuery} naam ka thekedar nahi mila. Neeche list se chunein.`,
        );
        setVoiceMismatchNote(req.amountMismatchNote);
        onAnnounce("Bill ke liye kaam match ho gaye.");
      } else {
        setVoiceMismatchNote(
          "Yeh naye kaam ki entry lag rahi hai. Bill ke liye thekedar aur rakam bolein, jaise: Ramesh ko ₹2,100 ka bill bhejna hai.",
        );
      }
    } catch (err) {
      if (reqId !== matchRequestIdRef.current || activeWorkerId !== workerIdRef.current) {
        return;
      }
      const msg = err instanceof Error ? err.message : "Matching failed.";
      setVoiceMismatchNote(msg);
      onAnnounce(msg);
    } finally {
      if (reqId === matchRequestIdRef.current) {
        setMatchingVoice(false);
      }
    }
  }

  async function handleMatchVoiceRequest(event: React.FormEvent) {
    event.preventDefault();
    billVoice.abort();
    await runVoiceMatch(voiceInput);
  }

  async function handleCreateInvoice(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedEmployerId || selectedLogIds.length === 0) {
      setGenerateError("Kam se kam ek bina bill wala kaam chunein.");
      return;
    }

    setGenerating(true);
    setGenerateError(null);
    setGeneratedSuccess(null);

    try {
      const response = await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workerId: worker.id,
          employerId: selectedEmployerId,
          workLogIds: selectedLogIds,
          reminderText: (customReminderText.trim() || defaultReminderText).trim(),
        }),
      });
      const data = (await response.json()) as { invoice?: InvoiceDto; error?: string } & Partial<InvoiceDto>;
      if (!response.ok) {
        throw new Error(data.error || "Bill nahi ban paaya.");
      }
      const created = data.invoice ?? (data.id ? (data as InvoiceDto) : null);
      if (created) {
        setGeneratedSuccess(created);
      }
      setSelectedLogIds([]);
      setCustomReminderText("");
      await onDataChanged();
      await fetchInvoices(statusFilter);
      onAnnounce("Naya bill ban gaya aur chuna gaya kaam lock ho gaya.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Bill banane mein dikkat aayi.";
      setGenerateError(msg);
      onAnnounce(msg);
    } finally {
      setGenerating(false);
    }
  }

  async function fetchInvoices(
    nextStatus: "all" | InvoiceStatus,
    cursor: string | null = null,
    append = false,
  ) {
    if (append) setLoadingMore(true);
    else setLoadingInvoices(true);
    setInvoicesError(null);

    try {
      const params = new URLSearchParams({
        workerId: worker.id,
        limit: "20",
      });
      if (nextStatus !== "all") {
        params.set("status", nextStatus);
      }
      if (cursor) {
        params.set("cursor", cursor);
      }
      const response = await fetch(`/api/invoices?${params.toString()}`);
      const data = (await response.json()) as PaginatedResponse<InvoiceDto> & { error?: string };
      if (!response.ok) {
        throw new Error(data.error || "Bills load nahi ho paaye.");
      }
      setInvoices((prev) => {
        if (!append) return data.items;
        const seen = new Set(prev.map((i) => i.id));
        return [...prev, ...data.items.filter((i) => !seen.has(i.id))];
      });
      setNextCursor(data.nextCursor);
      setHasMore(data.hasMore);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Bills load nahi ho paaye.";
      setInvoicesError(msg);
      onAnnounce(msg);
    } finally {
      setLoadingInvoices(false);
      setLoadingMore(false);
    }
  }

  function openPaymentModal(inv: InvoiceDto, mode: "payment" | "dispute") {
    setActiveModalInvoice(inv);
    setModalMode(mode);
    setPaidAmountInput(String(inv.paidAmount));
    setDisputeNoteInput(inv.disputeNote || "");
    setDisputeAttachmentUrl(null);
    setModalError(null);
  }

  async function handleDisputeProofUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setUploadingProof(true);
    setModalError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch("/api/uploads", {
        method: "POST",
        body: formData,
      });
      const data = (await response.json()) as { fileUrl?: string; error?: string };
      if (!response.ok || !data.fileUrl) {
        throw new Error(data.error || "Proof photo upload nahi ho paayi.");
      }
      setDisputeAttachmentUrl(data.fileUrl);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Proof upload failed.");
    } finally {
      setUploadingProof(false);
    }
  }

  async function handleModalSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!activeModalInvoice) return;

    setModalBusy(true);
    setModalError(null);

    try {
      const body: Record<string, unknown> = {};
      if (modalMode === "payment") {
        const parsedPaid = Number(paidAmountInput);
        if (
          Number.isNaN(parsedPaid) ||
          !Number.isInteger(parsedPaid) ||
          parsedPaid < 0 ||
          parsedPaid > activeModalInvoice.totalAmount
        ) {
          throw new Error(
            `Mila hua paisa 0 se ${formatINR(activeModalInvoice.totalAmount)} ke beech poora number hona chahiye.`,
          );
        }
        body.paidAmount = parsedPaid;
        body.status =
          parsedPaid === 0
            ? "unpaid"
            : parsedPaid === activeModalInvoice.totalAmount
              ? "paid"
              : "partial";
      } else {
        if (!disputeNoteInput.trim() && !disputeAttachmentUrl) {
          throw new Error("Vivad ki wajah ya photo proof zaroori hai.");
        }
        body.status = "disputed";
        body.disputeNote = disputeNoteInput.trim();
        if (disputeAttachmentUrl) {
          body.attachmentUrl = disputeAttachmentUrl;
          body.attachmentCaption = "Payment dispute proof";
        }
      }

      // Strictly await server confirmation before mutating invoice status in UI.
      const response = await fetch(`/api/invoices/${activeModalInvoice.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json()) as { invoice?: InvoiceDto; error?: string } & Partial<InvoiceDto>;
      if (!response.ok) {
        throw new Error(data.error || "Bill update nahi ho paaya.");
      }

      const updated = data.invoice ?? (data.id ? (data as InvoiceDto) : null);
      if (updated) {
        setInvoices((prev) => prev.map((inv) => (inv.id === updated.id ? updated : inv)));
      }
      setActiveModalInvoice(null);
      await onDataChanged();
      onAnnounce("Bill ka update save ho gaya.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Update failed.";
      setModalError(msg);
      onAnnounce(msg);
    } finally {
      setModalBusy(false);
    }
  }

  return (
    <section className="section-stack" aria-labelledby="bills-tab-heading">
      <div>
        <h2 id="bills-tab-heading" className="section-head">
          Bill Bhejein
        </h2>
        <p className="field-help">
          Thekedar chunein ya bolkar bill banayein aur WhatsApp pe yaad dilaayein.
        </p>
      </div>

      <section className="section-stack" aria-labelledby="create-invoice-heading">
        <form className="well-panel section-stack" onSubmit={handleMatchVoiceRequest}>
          <div className="field-group">
            <label className="field-label" htmlFor="invoice-voice-input">
              Kisko aur kitne ka bill bhejna hai?
            </label>
            <input
              id="invoice-voice-input"
              type="text"
              className="field-input"
              placeholder="Ramesh ko ₹2,100 ka bill bhejna hai"
              value={voiceInput}
              onChange={(event) => setVoiceInput(event.target.value)}
            />
          </div>

          <div className="action-row">
            <button
              type="button"
              className={`btn ${billVoice.listening ? "btn--recording" : "btn--quiet"}`}
              onClick={() => (billVoice.listening ? billVoice.stop() : billVoice.start())}
              aria-pressed={billVoice.listening}
            >
              {billVoice.listening ? (
                <Square size={16} aria-hidden="true" />
              ) : (
                <Mic size={16} aria-hidden="true" />
              )}
              <span>{billVoice.listening ? "Rukein" : "Bill Bolein"}</span>
            </button>
            <button
              type="submit"
              className="btn btn--quiet"
              disabled={matchingVoice}
              aria-busy={matchingVoice}
            >
              {matchingVoice ? (
                <progress className="loading-spinner" aria-label="Kaam khoja ja raha hai" />
              ) : (
                <Search size={16} aria-hidden="true" />
              )}
              <span>{matchingVoice ? "Khoj rahe hain…" : "Kaam Khojein"}</span>
            </button>
          </div>

          {billVoice.listening && billVoice.interimText ? (
            <p className="voice-live-line" role="status" aria-live="polite">
              <span className="voice-live-dot" aria-hidden="true" />
              <span>Sun rahe hain: {billVoice.interimText}</span>
            </p>
          ) : null}

          {billVoice.error ? (
            <p className="field-help field-help--error" role="alert">
              {billVoice.error}
            </p>
          ) : null}

          {voiceMatchInfo ? <p className="field-help">{voiceMatchInfo}</p> : null}
          {voiceMismatchNote ? (
            <p className="field-help field-help--error" role="status">
              {voiceMismatchNote}
            </p>
          ) : null}

          <details className="demo-bar">
            <summary>Demo / Sample try karein</summary>
            <div className="demo-bar__body">
              <button
                type="button"
                className="pill-btn whitespace-nowrap"
                onClick={() => {
                  const sample = "Ramesh ko ₹2,100 ka bill bhejna hai";
                  billVoice.abort();
                  setVoiceInput(sample);
                  void runVoiceMatch(sample);
                }}
              >
                Demo: ₹2,100 Bill
              </button>
            </div>
          </details>
        </form>

        <form
          className="confirm-panel"
          onSubmit={handleCreateInvoice}
          aria-labelledby="create-invoice-heading"
        >
          <h3 id="create-invoice-heading" className="sub-head">
            Naya Bill Banayein
          </h3>

          <div className="field-group">
            <label className="field-label" htmlFor="invoice-employer">
              Thekedar / Client
            </label>
            <select
              id="invoice-employer"
              className="field-select"
              value={selectedEmployerId}
              onChange={(event) => {
                setSelectedEmployerId(event.target.value);
                setSelectedLogIds([]);
                setGenerateError(null);
              }}
            >
              {employers.length === 0 ? (
                <option value="">Abhi koi thekedar nahi hai</option>
              ) : (
                employers.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name}
                    {emp.phone ? ` (${emp.phone})` : ""}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="section-stack">
            <p className="field-label">Bina bill wale kaam chunein</p>
            {unbilledForEmployer.length === 0 ? (
              <p className="field-help">
                Is thekedar ke liye koi bina bill wala kaam baki nahi hai.
              </p>
            ) : (
              <div className="ledger-list">
                {unbilledForEmployer.map((log) => {
                  const checked = selectedLogIds.includes(log.id);
                  const disabled = log.pendingAmount <= 0;
                  return (
                    <label key={log.id} className="check-row">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disabled}
                        onChange={(event) => {
                          if (event.target.checked) {
                            setSelectedLogIds((prev) => [...prev, log.id]);
                          } else {
                            setSelectedLogIds((prev) => prev.filter((id) => id !== log.id));
                          }
                        }}
                      />
                      <span className="flex flex-1 items-center justify-between gap-2 flex-wrap">
                        <span>
                          <strong>{log.taskSummary}</strong> ({formatDateDisplayIST(log.workDate)})
                        </span>
                        <span className="money-figure">{formatINR(log.pendingAmount)}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            )}

            {alreadyInvoicedForEmployer.length > 0 ? (
              <details className="details-box">
                <summary>
                  Pehle se bill ho chuka kaam ({alreadyInvoicedForEmployer.length})
                </summary>
                <div className="details-box__body">
                  {alreadyInvoicedForEmployer.map((log) => (
                    <div key={log.id} className="entry-row__top">
                      <span className="entry-row__meta">
                        {log.taskSummary} ({formatDateDisplayIST(log.workDate)})
                      </span>
                      <span className="status-pill">
                        <Lock size={13} aria-hidden="true" />
                        <span>{log.invoiceNumber}</span>
                      </span>
                    </div>
                  ))}
                </div>
              </details>
            ) : null}
          </div>

          <div className="summary-strip">
            <div className="summary-strip__row">
              <span className="summary-strip__label">Chune gaye kaam: {selectedLogs.length}</span>
              <span className="summary-strip__value">
                <strong>Kul Bill: {formatINR(selectedTotal)}</strong>
              </span>
            </div>
          </div>

          <details className="details-box">
            <summary>WhatsApp message dekhein / badlein</summary>
            <div className="details-box__body">
              <div className="field-group">
                <label className="field-label" htmlFor="invoice-reminder-text">
                  WhatsApp reminder message
                </label>
                <textarea
                  id="invoice-reminder-text"
                  className="field-textarea"
                  value={customReminderText || defaultReminderText}
                  onChange={(event) => setCustomReminderText(event.target.value)}
                />
              </div>
            </div>
          </details>

          {generateError ? (
            <p className="field-help field-help--error" role="alert">
              {generateError}
            </p>
          ) : null}

          <div className="action-row">
            <button
              type="submit"
              className="btn btn--primary"
              disabled={generating || selectedLogs.length === 0 || selectedTotal <= 0}
              aria-busy={generating}
            >
              {generating ? (
                <progress className="loading-spinner" aria-label="Bill ban raha hai" />
              ) : (
                <ReceiptIndianRupee size={18} aria-hidden="true" />
              )}
              <span>{generating ? "Bill ban raha hai…" : "Bill Banayein"}</span>
            </button>
          </div>
        </form>

        {generatedSuccess ? (
          <div className="well-panel--accent well-panel section-stack" role="status">
            <div className="action-row">
              <CheckCircle2 size={20} aria-hidden="true" />
              <p>
                <strong>Bill {generatedSuccess.invoiceNumber} ban gaya</strong>{" "}
                {generatedSuccess.employerName} ke liye ({formatINR(generatedSuccess.totalAmount)}).
              </p>
            </div>
            <div className="action-row">
              <a
                className="btn btn--quiet"
                href={generatedSuccess.waMeUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle size={16} aria-hidden="true" />
                <span>WhatsApp Bhejein</span>
              </a>
              <a
                className="btn btn--quiet"
                href={`/api/invoices/${generatedSuccess.id}/pdf`}
                download
              >
                <Download size={16} aria-hidden="true" />
                <span>Bill PDF</span>
              </a>
            </div>
          </div>
        ) : null}
      </section>

      <section className="section-stack" aria-labelledby="invoices-list-heading">
        <div className="ledger-entry__head">
          <h3 id="invoices-list-heading" className="sub-head">
            Purane Bills
          </h3>
        </div>

        <div className="action-row" role="tablist" aria-label="Bill status filter">
          {STATUS_FILTERS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={statusFilter === tab.id}
              className="pill-btn"
              onClick={() => {
                setStatusFilter(tab.id);
                fetchInvoices(tab.id);
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {invoicesError ? (
          <div className="well-panel--error well-panel" role="alert">
            <p className="field-help--error">{invoicesError}</p>
          </div>
        ) : null}

        {loadingInvoices ? (
          <div className="ledger-list">
            <div className="skeleton-block" />
            <div className="skeleton-block" />
          </div>
        ) : invoices.length === 0 ? (
          <div className="well-panel section-stack">
            <p className="field-help">
              Is filter mein koi bill nahi hai. Upar bina bill wala kaam chunkar bill banayein.
            </p>
          </div>
        ) : (
          <div className="ledger-list">
            {invoices.map((inv) => (
              <article key={inv.id} className="entry-row">
                <div className="entry-row__top">
                  <div className="entry-row__main">
                    <h4 className="entry-row__title">{inv.invoiceNumber}</h4>
                    <p className="entry-row__meta">
                      <span>{inv.employerName}</span>
                      {inv.employerDefaultSite ? <span>, {inv.employerDefaultSite}</span> : null}
                      <span>, {formatDateDisplayIST(inv.issuedAt)}</span>
                    </p>
                  </div>
                  <div className="entry-row__aside">
                    <span className="entry-row__balance">
                      <strong>Baki: {formatINR(inv.balanceDue)}</strong>
                    </span>
                    <span
                      className={`status-pill ${
                        inv.status === "paid"
                          ? "status-pill--paid"
                          : inv.status === "disputed"
                            ? "status-pill--disputed"
                            : inv.status === "partial"
                              ? "status-pill--partial"
                              : ""
                      }`}
                    >
                      {statusLabel(inv.status)}
                    </span>
                  </div>
                </div>

                {inv.disputeNote ? (
                  <div className="transcript-box" role="note">
                    <p className="field-help">
                      <AlertTriangle size={15} aria-hidden="true" className="inline-icon" />
                      <strong>Vivad Note:</strong> {inv.disputeNote}
                    </p>
                  </div>
                ) : null}

                {inv.attachments.length > 0 ? (
                  <div className="action-row">
                    {inv.attachments.map((att, idx) => (
                      <a
                        key={att.id}
                        href={att.fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="photo-thumb-btn"
                      >
                        <img
                          src={att.fileUrl}
                          alt={att.caption || `Bill proof ${idx + 1}`}
                          width={48}
                          height={48}
                        />
                        <span>{att.caption || "Vivad Proof"}</span>
                      </a>
                    ))}
                  </div>
                ) : null}

                <details className="details-box">
                  <summary>Bill ki poori detail</summary>
                  <div className="details-box__body">
                    <div className="summary-strip">
                      <div className="summary-strip__row">
                        <span className="summary-strip__label">Kul Bill</span>
                        <span className="summary-strip__value">{formatINR(inv.totalAmount)}</span>
                      </div>
                      <div className="summary-strip__row">
                        <span className="summary-strip__label">Mila Hua</span>
                        <span className="summary-strip__value">{formatINR(inv.paidAmount)}</span>
                      </div>
                      <div className="summary-strip__row">
                        <span className="summary-strip__label">Kaam</span>
                        <span className="summary-strip__value">{inv.workLogs.length}</span>
                      </div>
                      <div className="summary-strip__row">
                        <span className="summary-strip__label">Phone</span>
                        <span className="summary-strip__value">{inv.employerPhone || "Save nahi"}</span>
                      </div>
                    </div>
                    {inv.workLogs.length > 0 ? (
                      <ul className="section-stack">
                        {inv.workLogs.map((item) => (
                          <li key={item.id} className="summary-strip__row">
                            <span className="entry-row__meta">
                              {item.taskSummary} ({formatDateDisplayIST(item.workDate)})
                            </span>
                            <span className="money-figure">{formatINR(item.pendingAmount)}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </details>

                <div className="action-row">
                  <a
                    className="btn btn--quiet"
                    href={inv.waMeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <MessageCircle size={16} aria-hidden="true" />
                    <span>WhatsApp Bhejein</span>
                  </a>
                  <button
                    type="button"
                    className="btn btn--quiet"
                    onClick={() => openPaymentModal(inv, "payment")}
                  >
                    Payment Update
                  </button>
                  <a
                    className="btn btn--quiet"
                    href={`/api/invoices/${inv.id}/pdf`}
                    download
                  >
                    <Download size={16} aria-hidden="true" />
                    <span>Bill PDF</span>
                  </a>
                </div>
              </article>
            ))}

            {hasMore && nextCursor ? (
              <div className="action-row">
                <button
                  type="button"
                  className="btn btn--quiet"
                  disabled={loadingMore}
                  onClick={() => fetchInvoices(statusFilter, nextCursor, true)}
                >
                  {loadingMore ? "Load ho raha hai…" : "Aur Bills Dekhein"}
                </button>
              </div>
            ) : null}
          </div>
        )}

        <p className="field-help">
          WhatsApp khulne ke baad message khud bhejein. App automatic message nahi bhejta.
        </p>
      </section>

      <dialog
        ref={modalRef}
        className="modal-dialog"
        aria-labelledby="payment-modal-title"
        onCancel={(event) => {
          event.preventDefault();
          if (!modalBusy) setActiveModalInvoice(null);
        }}
        onClick={(event) => {
          if (event.target === modalRef.current && !modalBusy) {
            setActiveModalInvoice(null);
          }
        }}
      >
        {activeModalInvoice ? (
          <form className="section-stack" onSubmit={handleModalSubmit}>
            <div className="ledger-entry__head">
              <div>
                <h3 id="payment-modal-title" className="sub-head">
                  {activeModalInvoice.invoiceNumber} Update Karein
                </h3>
                <p className="field-help">
                  {activeModalInvoice.employerName} (Kul:{" "}
                  {formatINR(activeModalInvoice.totalAmount)})
                </p>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Payment modal band karein"
                disabled={modalBusy}
                onClick={() => setActiveModalInvoice(null)}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            <div className="action-row">
              <button
                type="button"
                className="pill-btn"
                aria-pressed={modalMode === "payment"}
                onClick={() => {
                  setModalMode("payment");
                  setModalError(null);
                }}
              >
                Payment Likhein
              </button>
              <button
                type="button"
                className="pill-btn"
                aria-pressed={modalMode === "dispute"}
                onClick={() => {
                  setModalMode("dispute");
                  setModalError(null);
                }}
              >
                Vivad Darj Karein
              </button>
            </div>

            {modalMode === "payment" ? (
              <div className="section-stack">
                <div className="field-group">
                  <label className="field-label" htmlFor="modal-paid-amount">
                    Ab tak mila kul paisa (₹)
                  </label>
                  <input
                    id="modal-paid-amount"
                    type="number"
                    min={0}
                    max={activeModalInvoice.totalAmount}
                    step={1}
                    required
                    className="field-input"
                    value={paidAmountInput}
                    onChange={(event) => setPaidAmountInput(event.target.value)}
                  />
                  <p className="field-help">
                    Abhi tak mila: {formatINR(activeModalInvoice.paidAmount)}. Kul bill:{" "}
                    {formatINR(activeModalInvoice.totalAmount)}.
                  </p>
                </div>

                <div className="action-row">
                  <button
                    type="button"
                    className="btn btn--quiet"
                    onClick={() =>
                      setPaidAmountInput(
                        String(
                          Math.min(
                            activeModalInvoice.totalAmount,
                            activeModalInvoice.paidAmount + 500,
                          ),
                        ),
                      )
                    }
                  >
                    + ₹500 Mila
                  </button>
                  <button
                    type="button"
                    className="btn btn--quiet"
                    onClick={() => setPaidAmountInput(String(activeModalInvoice.totalAmount))}
                  >
                    Poora {formatINR(activeModalInvoice.totalAmount)}
                  </button>
                </div>
              </div>
            ) : (
              <div className="section-stack">
                <div className="field-group">
                  <label className="field-label" htmlFor="modal-dispute-note">
                    Vivad / Dikkat ki wajah (Zaroori)
                  </label>
                  <textarea
                    id="modal-dispute-note"
                    className="field-textarea"
                    required
                    placeholder="Overtime ya rate mein fark ki wajah likhein"
                    value={disputeNoteInput}
                    onChange={(event) => setDisputeNoteInput(event.target.value)}
                  />
                </div>

                <div className="action-row">
                  <label className="btn btn--quiet" htmlFor="dispute-proof-upload">
                    <Camera size={16} aria-hidden="true" />
                    <span>{disputeAttachmentUrl ? "Proof Photo Jud Gayi" : "Proof Photo Jodein"}</span>
                  </label>
                  <input
                    id="dispute-proof-upload"
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="visually-hidden"
                    onChange={handleDisputeProofUpload}
                  />
                  {uploadingProof ? (
                    <progress className="loading-spinner" aria-label="Proof upload ho raha hai" />
                  ) : null}
                </div>
              </div>
            )}

            {modalError ? (
              <p className="field-help field-help--error" role="alert">
                {modalError}
              </p>
            ) : null}

            <div className="action-row">
              <button
                type="submit"
                className="btn btn--primary"
                disabled={modalBusy}
                aria-busy={modalBusy}
              >
                {modalBusy ? (
                  <progress className="loading-spinner" aria-label="Server se confirm ho raha hai" />
                ) : null}
                <span>
                  {modalBusy
                    ? "Save ho raha hai…"
                    : modalMode === "payment"
                      ? "Payment Save Karein"
                      : "Vivad Save Karein"}
                </span>
              </button>
              <button
                type="button"
                className="btn btn--quiet"
                disabled={modalBusy}
                onClick={() => setActiveModalInvoice(null)}
              >
                Band Karein
              </button>
            </div>
          </form>
        ) : null}
      </dialog>
    </section>
  );
}
