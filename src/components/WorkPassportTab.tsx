"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Lock,
  Pencil,
  RotateCcw,
  Save,
  X,
} from "lucide-react";
import { computePendingAmount, formatDateDisplayIST, formatINR } from "@/lib/money";
import type {
  AttachmentDto,
  EmployerDto,
  PaginatedResponse,
  PassportKpisDto,
  SkillStatDto,
  WorkLogDto,
  WorkerDto,
} from "@/lib/types";

interface WorkPassportTabProps {
  worker: WorkerDto;
  kpis: PassportKpisDto;
  skills: SkillStatDto[];
  employers: EmployerDto[];
  initialRecords: WorkLogDto[];
  initialNextCursor: string | null;
  initialHasMore: boolean;
  onDataChanged: () => Promise<void> | void;
  onGoToLog: () => void;
  onAnnounce: (message: string) => void;
}

interface QuickEditDraft {
  id: string;
  taskSummary: string;
  location: string;
  materialsNote: string;
  wageAgreed: string;
  amountReceived: string;
  advanceAmount: string;
  materialCost: string;
  deductMaterial: boolean;
  lockedByInvoice: boolean;
}

export function WorkPassportTab({
  worker,
  kpis,
  skills,
  employers,
  initialRecords,
  initialNextCursor,
  initialHasMore,
  onDataChanged,
  onGoToLog,
  onAnnounce,
}: WorkPassportTabProps) {
  const photoDialogRef = useRef<HTMLDialogElement>(null);

  const [records, setRecords] = useState<WorkLogDto[]>(initialRecords);
  const [nextCursor, setNextCursor] = useState<string | null>(initialNextCursor);
  const [hasMore, setHasMore] = useState<boolean>(initialHasMore);

  const [searchQuery, setSearchQuery] = useState("");
  const [employerFilter, setEmployerFilter] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const [editing, setEditing] = useState<QuickEditDraft | null>(null);
  const [failedEdit, setFailedEdit] = useState<{
    id: string;
    payload: Record<string, unknown>;
    message: string;
  } | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<AttachmentDto | null>(null);

  useEffect(() => {
    if (!searchQuery.trim() && !employerFilter) {
      setRecords(initialRecords);
      setNextCursor(initialNextCursor);
      setHasMore(initialHasMore);
    }
  }, [worker.id, initialRecords, initialNextCursor, initialHasMore, searchQuery, employerFilter]);

  useEffect(() => {
    setSearchQuery("");
    setEmployerFilter("");
    setEditing(null);
    setFailedEdit(null);
    setFetchError(null);
  }, [worker.id]);

  useEffect(() => {
    const dialog = photoDialogRef.current;
    if (!dialog) return;
    if (previewAttachment) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [previewAttachment]);

  async function fetchFilteredRecords(
    q: string,
    empId: string,
    cursor: string | null = null,
    append = false,
  ) {
    if (append) setLoadingMore(true);
    else setLoading(true);
    setFetchError(null);

    try {
      const params = new URLSearchParams({
        workerId: worker.id,
        limit: "20",
      });
      if (q.trim()) params.set("q", q.trim());
      if (empId) params.set("employerId", empId);
      if (cursor) params.set("cursor", cursor);

      const response = await fetch(`/api/records?${params.toString()}`);
      const data = (await response.json()) as PaginatedResponse<WorkLogDto> & { error?: string };
      if (!response.ok) {
        throw new Error(data.error || "Hisaab load nahi ho paaya.");
      }

      setRecords((prev) => {
        if (!append) return data.items;
        const existingIds = new Set(prev.map((item) => item.id));
        return [...prev, ...data.items.filter((item) => !existingIds.has(item.id))];
      });
      setNextCursor(data.nextCursor);
      setHasMore(data.hasMore);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Records load nahi ho paaye.";
      setFetchError(msg);
      onAnnounce(msg);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }

  async function handleCopyShareLink() {
    const shareUrl = `${window.location.origin}/passport/${worker.publicSlug}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      onAnnounce("Share link copy ho gayi");
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      onAnnounce(`Share link: ${shareUrl}`);
    }
  }

  function startQuickEdit(log: WorkLogDto) {
    setFailedEdit(null);
    setEditing({
      id: log.id,
      taskSummary: log.taskSummary,
      location: log.location || "",
      materialsNote: log.materialsNote || "",
      wageAgreed: String(log.wageAgreed),
      amountReceived: String(log.amountReceived),
      advanceAmount: String(log.advanceAmount),
      materialCost: String(log.materialCost),
      deductMaterial: log.deductMaterial,
      lockedByInvoice: Boolean(log.invoiceId),
    });
  }

  async function submitPatchWithRollback(
    logId: string,
    payload: Record<string, unknown>,
    optimisticLog: WorkLogDto,
  ) {
    const previousRecords = records;
    setRecords((prev) => prev.map((r) => (r.id === logId ? optimisticLog : r)));
    setEditing(null);
    setFailedEdit(null);

    try {
      const response = await fetch(`/api/records/${logId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as { record?: WorkLogDto; error?: string } & Partial<WorkLogDto>;
      if (!response.ok) {
        throw new Error(data.error || "Badlaav save nahi ho paaya.");
      }
      const updated = data.record ?? (data.id ? (data as WorkLogDto) : optimisticLog);
      setRecords((prev) => prev.map((r) => (r.id === logId ? updated : r)));
      onAnnounce("Record update ho gaya");
      await onDataChanged();
    } catch (err) {
      setRecords(previousRecords);
      const msg = err instanceof Error ? err.message : "Badlaav save nahi ho paaya.";
      setFailedEdit({ id: logId, payload, message: msg });
      onAnnounce(`Badlaav wapas ho gaya: ${msg}`);
    }
  }

  async function handleQuickEditSubmit(event: React.FormEvent, original: WorkLogDto) {
    event.preventDefault();
    if (!editing) return;

    const payload: Record<string, unknown> = {
      taskSummary: editing.taskSummary.trim(),
      location: editing.location.trim() || null,
      materialsNote: editing.materialsNote.trim() || null,
    };

    const nextWage = editing.lockedByInvoice
      ? original.wageAgreed
      : Number(editing.wageAgreed || "0");
    const nextReceived = editing.lockedByInvoice
      ? original.amountReceived
      : Number(editing.amountReceived || "0");
    const nextAdvance = editing.lockedByInvoice
      ? original.advanceAmount
      : Number(editing.advanceAmount || "0");
    const nextMaterial = editing.lockedByInvoice
      ? original.materialCost
      : Number(editing.materialCost || "0");
    const nextDeduct = editing.lockedByInvoice ? original.deductMaterial : editing.deductMaterial;

    if (!editing.lockedByInvoice) {
      payload.wageAgreed = nextWage;
      payload.amountReceived = nextReceived;
      payload.advanceAmount = nextAdvance;
      payload.materialCost = nextMaterial;
      payload.deductMaterial = nextDeduct;
    }

    const optimisticLog: WorkLogDto = {
      ...original,
      taskSummary: String(payload.taskSummary),
      location: payload.location as string | null,
      materialsNote: payload.materialsNote as string | null,
      wageAgreed: nextWage,
      amountReceived: nextReceived,
      advanceAmount: nextAdvance,
      materialCost: nextMaterial,
      deductMaterial: nextDeduct,
      pendingAmount: computePendingAmount({
        wageAgreed: nextWage,
        amountReceived: nextReceived,
        advanceAmount: nextAdvance,
        materialCost: nextMaterial,
        deductMaterial: nextDeduct,
      }),
    };

    await submitPatchWithRollback(original.id, payload, optimisticLog);
  }

  return (
    <section className="section-stack" aria-labelledby="passport-tab-heading">
      <div className="ledger-entry__head">
        <div>
          <h2 id="passport-tab-heading" className="section-head">
            Mera Hisaab
          </h2>
          <p className="field-help">
            <span>{worker.fullName}</span>
            <span>, {worker.primaryTrade}</span>
            {worker.city ? <span>, {worker.city}</span> : null}
          </p>
        </div>
        <span className="status-pill" role="status">
          Khud ka record
        </span>
      </div>

      <div className="hero-balance" role="region" aria-label="Hisaab ka khulaasa">
        <div className="hero-balance__main">
          <span className="hero-balance__label">Total Baki</span>
          <span className="hero-balance__amount">{formatINR(kpis.totalPending)}</span>
        </div>
        <div className="hero-balance__sub">
          <div className="hero-balance__stat">
            <span className="hero-balance__stat-label">Total Kamayi</span>
            <span className="hero-balance__stat-value">{formatINR(kpis.totalAgreed)}</span>
          </div>
          <div className="hero-balance__stat">
            <span className="hero-balance__stat-label">Din Kaam Kiya</span>
            <span className="hero-balance__stat-value">{kpis.totalDaysWorked}</span>
          </div>
        </div>
      </div>

      <div className="action-row">
        <a
          className="btn btn--primary"
          href={`/api/passport/pdf?workerId=${encodeURIComponent(worker.id)}`}
          download
        >
          <Download size={18} aria-hidden="true" />
          <span>PDF Download</span>
        </a>
        <button type="button" className="btn btn--quiet" onClick={handleCopyShareLink}>
          {copiedLink ? (
            <Check size={16} aria-hidden="true" />
          ) : (
            <Copy size={16} aria-hidden="true" />
          )}
          <span>{copiedLink ? "Link Copy Ho Gayi" : "Share Link"}</span>
        </button>
      </div>

      {!worker.publicEnabled ? (
        <p className="field-help">Public sharing band hai. Menu se chalu kar sakte hain.</p>
      ) : null}

      <details className="details-box">
        <summary>Hunar aur Public Page ({skills.length})</summary>
        <div className="details-box__body">
          {skills.length > 0 ? (
            <div className="action-row">
              {skills.map((skill) => (
                <span key={skill.name} className="skill-pill">
                  {skill.name} ({skill.count})
                </span>
              ))}
            </div>
          ) : (
            <p className="field-help">Kaam likhne par hunar yahan dikhenge.</p>
          )}
          <div className="summary-strip">
            <div className="summary-strip__row">
              <span className="summary-strip__label">Kul Mila + Advance</span>
              <span className="summary-strip__value">{formatINR(kpis.totalReceived)}</span>
            </div>
            <div className="summary-strip__row">
              <span className="summary-strip__label">Samaan ka kharch alag</span>
              <span className="summary-strip__value">{formatINR(kpis.totalMaterialCost)}</span>
            </div>
          </div>
          <div className="action-row">
            <a
              className="btn btn--quiet"
              href={`/passport/${worker.publicSlug}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink size={16} aria-hidden="true" />
              <span>Public Page Dekhein</span>
            </a>
          </div>
        </div>
      </details>

      <search aria-label="Purana kaam khojein">
        <form
          className="filter-bar"
          onSubmit={(event) => {
            event.preventDefault();
            fetchFilteredRecords(searchQuery, employerFilter);
          }}
        >
          <div className="field-group">
            <label className="field-label" htmlFor="passport-search">
              Kaam ya site khojein
            </label>
            <input
              id="passport-search"
              type="search"
              className="field-input"
              placeholder="Putty, Ramesh, Vaishali Nagar"
              value={searchQuery}
              onChange={(event) => {
                const nextQ = event.target.value;
                setSearchQuery(nextQ);
                fetchFilteredRecords(nextQ, employerFilter);
              }}
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="passport-employer">
              Thekedar
            </label>
            <select
              id="passport-employer"
              className="field-select"
              value={employerFilter}
              onChange={(event) => {
                const nextEmp = event.target.value;
                setEmployerFilter(nextEmp);
                fetchFilteredRecords(searchQuery, nextEmp);
              }}
            >
              <option value="">Sabhi thekedar</option>
              {employers.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name}
                </option>
              ))}
            </select>
          </div>
        </form>
      </search>

      {failedEdit ? (
        <div className="well-panel--error well-panel section-stack" role="alert">
          <p className="field-help--error">Badlaav wapas ho gaya: {failedEdit.message}</p>
          <div className="action-row">
            <button
              type="button"
              className="btn btn--quiet"
              onClick={() => {
                const target = records.find((r) => r.id === failedEdit.id);
                if (!target) return;
                const retryDraft: WorkLogDto = {
                  ...target,
                  taskSummary:
                    (failedEdit.payload.taskSummary as string | undefined) ?? target.taskSummary,
                  location:
                    failedEdit.payload.location !== undefined
                      ? (failedEdit.payload.location as string | null)
                      : target.location,
                  materialsNote:
                    failedEdit.payload.materialsNote !== undefined
                      ? (failedEdit.payload.materialsNote as string | null)
                      : target.materialsNote,
                };
                submitPatchWithRollback(failedEdit.id, failedEdit.payload, retryDraft);
              }}
            >
              <RotateCcw size={16} aria-hidden="true" />
              <span>Dobara Karein</span>
            </button>
            <button
              type="button"
              className="btn btn--quiet"
              onClick={() => setFailedEdit(null)}
            >
              Band Karein
            </button>
          </div>
        </div>
      ) : null}

      {fetchError ? (
        <div className="well-panel--error well-panel section-stack" role="alert">
          <p className="field-help--error">{fetchError}</p>
          <div className="action-row">
            <button
              type="button"
              className="btn btn--quiet"
              onClick={() => fetchFilteredRecords(searchQuery, employerFilter)}
            >
              Dobara Load Karein
            </button>
          </div>
        </div>
      ) : null}

      {loading ? (
        <div className="ledger-list" aria-label="Kaam load ho raha hai">
          <div className="skeleton-block" />
          <div className="skeleton-block" />
          <div className="skeleton-block" />
        </div>
      ) : records.length === 0 ? (
        <div className="well-panel section-stack">
          <h3 className="sub-head">Koi kaam nahi mila</h3>
          <p className="field-help">Bolkar apna pehla kaam likhein ya filter hata dein.</p>
          <div className="action-row">
            {searchQuery || employerFilter ? (
              <button
                type="button"
                className="btn btn--quiet"
                onClick={() => {
                  setSearchQuery("");
                  setEmployerFilter("");
                  fetchFilteredRecords("", "");
                }}
              >
                Filter Hatayein
              </button>
            ) : (
              <button type="button" className="btn btn--primary" onClick={onGoToLog}>
                Pehla Kaam Likhein
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="ledger-list">
          {records.map((log) => {
            const isEditing = editing?.id === log.id;
            return (
              <article key={log.id} className="entry-row">
                <div className="entry-row__top">
                  <div className="entry-row__main">
                    <h3 className="entry-row__title">{log.taskSummary}</h3>
                    <p className="entry-row__meta">
                      <span>{formatDateDisplayIST(log.workDate)}</span>
                      <span>, {log.employerName || "Direct / Khud"}</span>
                      {log.location ? <span>, {log.location}</span> : null}
                    </p>
                  </div>
                  <div className="entry-row__aside">
                    <span className="entry-row__balance">
                      <strong>Baki: {formatINR(log.pendingAmount)}</strong>
                    </span>
                    {log.invoiceNumber ? (
                      <span
                        className={`status-pill ${
                          log.invoiceStatus === "paid"
                            ? "status-pill--paid"
                            : log.invoiceStatus === "disputed"
                              ? "status-pill--disputed"
                              : log.invoiceStatus === "partial"
                                ? "status-pill--partial"
                                : ""
                        }`}
                      >
                        <Lock size={13} aria-hidden="true" />
                        <span>{log.invoiceNumber}</span>
                      </span>
                    ) : (
                      <span className="status-pill">Bina Bill</span>
                    )}
                  </div>
                </div>

                {log.attachments.length > 0 ? (
                  <div className="action-row">
                    {log.attachments.map((att) => (
                      <button
                        key={att.id}
                        type="button"
                        className="photo-thumb-btn"
                        onClick={() => setPreviewAttachment(att)}
                      >
                        <img
                          src={att.fileUrl}
                          alt={att.caption || `${log.taskSummary} photo`}
                          width={48}
                          height={48}
                        />
                        <span>{att.caption || "Photo Dekhein"}</span>
                      </button>
                    ))}
                  </div>
                ) : null}

                {!isEditing ? (
                  <details className="details-box">
                    <summary>Puri detail dekhein / badlein</summary>
                    <div className="details-box__body">
                      <div className="summary-strip">
                        <div className="summary-strip__row">
                          <span className="summary-strip__label">Tay</span>
                          <span className="summary-strip__value">{formatINR(log.wageAgreed)}</span>
                        </div>
                        <div className="summary-strip__row">
                          <span className="summary-strip__label">Mila</span>
                          <span className="summary-strip__value">
                            {formatINR(log.amountReceived)}
                          </span>
                        </div>
                        <div className="summary-strip__row">
                          <span className="summary-strip__label">Advance</span>
                          <span className="summary-strip__value">
                            {formatINR(log.advanceAmount)}
                          </span>
                        </div>
                        <div className="summary-strip__row">
                          <span className="summary-strip__label">
                            Samaan ({log.deductMaterial ? "Kata" : "Alag"})
                          </span>
                          <span className="summary-strip__value">
                            {formatINR(log.materialCost)}
                            {log.materialsNote ? ` (${log.materialsNote})` : ""}
                          </span>
                        </div>
                      </div>

                      {log.skills.length > 0 ? (
                        <div className="action-row">
                          {log.skills.map((skill) => (
                            <span key={skill} className="skill-pill">
                              {skill}
                            </span>
                          ))}
                        </div>
                      ) : null}

                      <p className="field-help">{log.hoursWorked} ghante kaam</p>
                      {log.rawTranscript ? (
                        <p className="field-help">Bola tha: {log.rawTranscript}</p>
                      ) : null}

                      <div className="action-row">
                        <button
                          type="button"
                          className="btn btn--quiet"
                          onClick={() => startQuickEdit(log)}
                        >
                          <Pencil size={15} aria-hidden="true" />
                          <span>Detail Badlein</span>
                        </button>
                      </div>
                    </div>
                  </details>
                ) : null}

                {isEditing && editing ? (
                  <form
                    className="well-panel section-stack"
                    onSubmit={(event) => handleQuickEditSubmit(event, log)}
                  >
                    <p className="field-help">
                      {editing.lockedByInvoice
                        ? "Bill ho chuka record: sirf kaam aur samaan note badal sakte hain."
                        : "Badlaav turant save hoga."}
                    </p>
                    <div className="form-grid-2">
                      <div className="field-group">
                        <label className="field-label" htmlFor={`edit-task-${log.id}`}>
                          Kaam ka vivaran
                        </label>
                        <input
                          id={`edit-task-${log.id}`}
                          type="text"
                          required
                          minLength={2}
                          className="field-input"
                          value={editing.taskSummary}
                          onChange={(event) =>
                            setEditing({ ...editing, taskSummary: event.target.value })
                          }
                        />
                      </div>
                      <div className="field-group">
                        <label className="field-label" htmlFor={`edit-loc-${log.id}`}>
                          Jagah
                        </label>
                        <input
                          id={`edit-loc-${log.id}`}
                          type="text"
                          className="field-input"
                          value={editing.location}
                          onChange={(event) =>
                            setEditing({ ...editing, location: event.target.value })
                          }
                        />
                      </div>
                    </div>

                    <div className="field-group">
                      <label className="field-label" htmlFor={`edit-matnote-${log.id}`}>
                        Samaan ka note
                      </label>
                      <input
                        id={`edit-matnote-${log.id}`}
                        type="text"
                        className="field-input"
                        value={editing.materialsNote}
                        onChange={(event) =>
                          setEditing({ ...editing, materialsNote: event.target.value })
                        }
                      />
                    </div>

                    {!editing.lockedByInvoice ? (
                      <div className="form-grid-2">
                        <div className="field-group">
                          <label className="field-label" htmlFor={`edit-wage-${log.id}`}>
                            Tay Majdoori (₹)
                          </label>
                          <input
                            id={`edit-wage-${log.id}`}
                            type="number"
                            min={0}
                            step={1}
                            required
                            className="field-input"
                            value={editing.wageAgreed}
                            onChange={(event) =>
                              setEditing({ ...editing, wageAgreed: event.target.value })
                            }
                          />
                        </div>
                        <div className="field-group">
                          <label className="field-label" htmlFor={`edit-adv-${log.id}`}>
                            Advance (₹)
                          </label>
                          <input
                            id={`edit-adv-${log.id}`}
                            type="number"
                            min={0}
                            step={1}
                            className="field-input"
                            value={editing.advanceAmount}
                            onChange={(event) =>
                              setEditing({ ...editing, advanceAmount: event.target.value })
                            }
                          />
                        </div>
                      </div>
                    ) : null}

                    <div className="action-row">
                      <button type="submit" className="btn btn--primary">
                        <Save size={16} aria-hidden="true" />
                        <span>Badlein Save Karein</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn--quiet"
                        onClick={() => setEditing(null)}
                      >
                        Rehne Dein
                      </button>
                    </div>
                  </form>
                ) : null}
              </article>
            );
          })}

          {hasMore && nextCursor ? (
            <div className="action-row">
              <button
                type="button"
                className="btn btn--quiet"
                disabled={loadingMore}
                aria-busy={loadingMore}
                onClick={() =>
                  fetchFilteredRecords(searchQuery, employerFilter, nextCursor, true)
                }
              >
                {loadingMore ? (
                  <progress className="loading-spinner" aria-label="Aur kaam load ho raha hai" />
                ) : null}
                <span>{loadingMore ? "Load ho raha hai…" : "Aur Dekhein"}</span>
              </button>
            </div>
          ) : null}
        </div>
      )}

      <dialog
        ref={photoDialogRef}
        className="modal-dialog"
        aria-labelledby="photo-preview-title"
        onCancel={(event) => {
          event.preventDefault();
          setPreviewAttachment(null);
        }}
        onClick={(event) => {
          if (event.target === photoDialogRef.current) {
            setPreviewAttachment(null);
          }
        }}
      >
        {previewAttachment ? (
          <div className="section-stack">
            <div className="ledger-entry__head">
              <h3 id="photo-preview-title" className="sub-head">
                {previewAttachment.caption || "Kaam ki Photo"}
              </h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Photo preview band karein"
                onClick={() => setPreviewAttachment(null)}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <img
              src={previewAttachment.fileUrl}
              alt={previewAttachment.caption || "Kaam ki photo"}
              width={640}
              height={480}
              className="thumb-img"
            />
          </div>
        ) : null}
      </dialog>
    </section>
  );
}
