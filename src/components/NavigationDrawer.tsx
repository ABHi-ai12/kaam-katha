"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, ExternalLink, RefreshCw, ShieldAlert, UserCheck, X } from "lucide-react";
import type { WorkerDto } from "@/lib/types";

interface NavigationDrawerProps {
  open: boolean;
  onClose: () => void;
  workers: WorkerDto[];
  activeWorker: WorkerDto;
  onSelectWorker: (workerId: string) => void;
  onWorkerUpdated: (worker: WorkerDto) => void;
  onAnnounce: (message: string) => void;
}

export function NavigationDrawer({
  open,
  onClose,
  workers,
  activeWorker,
  onSelectWorker,
  onWorkerUpdated,
  onAnnounce,
}: NavigationDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const hasSeenSheetRef = useRef(false);

  const [slugBusy, setSlugBusy] = useState(false);
  const [slugError, setSlugError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    const track = trackRef.current;
    if (!dialog || !track) return;

    if (open) {
      hasSeenSheetRef.current = false;
      if (!dialog.open) {
        dialog.showModal();
      }
      // Always reset horizontal scroll-snap track so the drawer opens cleanly to the sheet.
      track.scrollLeft = 0;
      const rafId = requestAnimationFrame(() => {
        track.scrollLeft = 0;
      });
      return () => cancelAnimationFrame(rafId);
    }

    hasSeenSheetRef.current = false;
    if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const track = trackRef.current;
    const sheet = sheetRef.current;
    if (!track || !sheet) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.intersectionRatio >= 0.75) {
            hasSeenSheetRef.current = true;
          } else if (hasSeenSheetRef.current && entry.intersectionRatio < 0.2) {
            onClose();
          }
        }
      },
      {
        root: track,
        threshold: [0, 0.2, 0.75],
      },
    );

    observer.observe(sheet);
    return () => observer.disconnect();
  }, [open, onClose]);

  async function handleSlugAction(action: "regenerate" | "toggle") {
    setSlugBusy(true);
    setSlugError(null);
    try {
      const response = await fetch("/api/passport/slug", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workerId: activeWorker.id,
          action,
          enabled: action === "toggle" ? !activeWorker.publicEnabled : undefined,
        }),
      });
      const payload = (await response.json()) as { worker?: WorkerDto; error?: string } & Partial<WorkerDto>;
      if (!response.ok) {
        throw new Error(payload.error || "Could not update public share settings.");
      }
      const updated = payload.worker ?? (payload.id ? (payload as WorkerDto) : null);
      if (updated) {
        onWorkerUpdated(updated);
        onAnnounce(
          action === "regenerate"
            ? `Public Passport link regenerated to ${updated.publicSlug}`
            : updated.publicEnabled
              ? "Public Work Passport sharing enabled"
              : "Public Work Passport sharing paused",
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Share update failed.";
      setSlugError(msg);
      onAnnounce(msg);
    } finally {
      setSlugBusy(false);
    }
  }

  async function handleCopyShareLink() {
    const shareUrl = `${window.location.origin}/passport/${activeWorker.publicSlug}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      onAnnounce("Public Work Passport link copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onAnnounce(`Share URL: ${shareUrl}`);
    }
  }

  return (
    <dialog
      id="kaamkatha-drawer"
      ref={dialogRef}
      className="drawer-dialog"
      aria-labelledby="drawer-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) {
          onClose();
        }
      }}
    >
      <div ref={trackRef} className="drawer-track">
        <aside ref={sheetRef} className="drawer-sheet" aria-label="Account and app settings">
          <div className="ledger-entry__head">
            <h2 id="drawer-title" className="section-head">
              Account and Settings
            </h2>
            <button
              type="button"
              className="icon-btn"
              onClick={onClose}
              aria-label="Close navigation menu"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>

          <section className="section-stack" aria-labelledby="drawer-persona-head">
            <h3 id="drawer-persona-head" className="sub-head">
              Switch Worker Persona
            </h3>
            <div className="ledger-list">
              {workers.map((w) => {
                const isActive = w.id === activeWorker.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    className="persona-btn"
                    aria-pressed={isActive}
                    onClick={() => {
                      onSelectWorker(w.id);
                      onClose();
                    }}
                  >
                    <UserCheck size={18} aria-hidden="true" />
                    <span className="flex flex-col">
                      <span>{w.fullName}</span>
                      <span className="kpi-sub">
                        {w.primaryTrade}
                        {w.city ? `, ${w.city}` : ""}
                        {typeof w.workLogCount === "number" ? ` (${w.workLogCount} logs)` : ""}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="well-panel section-stack" aria-labelledby="drawer-share-head">
            <h3 id="drawer-share-head" className="sub-head">
              Public Work Passport
            </h3>
            <p className="field-help">
              Status:{" "}
              <strong>
                {activeWorker.publicEnabled ? "Public sharing ON" : "Public sharing paused"}
              </strong>
            </p>
            <p className="money-figure">/passport/{activeWorker.publicSlug}</p>

            <div className="action-row">
              <button
                type="button"
                className="btn btn--quiet"
                disabled={slugBusy}
                onClick={() => handleSlugAction("toggle")}
              >
                {slugBusy ? (
                  <progress className="loading-spinner" aria-label="Updating sharing" />
                ) : null}
                <span>
                  {activeWorker.publicEnabled ? "Pause Public Link" : "Enable Public Link"}
                </span>
              </button>
              <button
                type="button"
                className="btn btn--quiet"
                disabled={slugBusy}
                onClick={() => handleSlugAction("regenerate")}
              >
                <RefreshCw size={16} aria-hidden="true" />
                <span>Regenerate Link</span>
              </button>
            </div>

            <div className="action-row">
              <button type="button" className="btn btn--quiet" onClick={handleCopyShareLink}>
                {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                <span>{copied ? "Link Copied" : "Copy Share Link"}</span>
              </button>
              <a
                className="btn btn--quiet"
                href={`/passport/${activeWorker.publicSlug}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={16} aria-hidden="true" />
                <span>Open Public Page</span>
              </a>
            </div>

            <p className="field-help field-help--error" role="alert">
              {slugError || ""}
            </p>
          </section>

          <section className="well-panel section-stack" aria-labelledby="drawer-wispr-head">
            <h3 id="drawer-wispr-head" className="sub-head">
              Wispr Flow Dictation Guide
            </h3>
            <p className="field-help">
              Tap the text box on Bol Kar Likhein, then trigger Wispr Flow on your keyboard to
              dictate in Hindi or Hinglish. Wispr Flow inserts spoken text directly into the focused
              field, or you can type manually anytime.
            </p>
            <p className="field-help">
              Wispr Flow MCP is only optional Notetaker context for developer workflows and does not
              capture live app audio.
            </p>
          </section>

          <section className="well-panel--warn well-panel section-stack" aria-labelledby="drawer-trust-head">
            <h3 id="drawer-trust-head" className="sub-head">
              <ShieldAlert size={18} aria-hidden="true" className="inline-icon" />
              Credibility Notice
            </h3>
            <p className="field-help">
              KaamKatha keeps a worker-controlled, timestamped work ledger. It does not adjudicate
              legal disputes or guarantee employer payment.
            </p>
          </section>
        </aside>

        <div
          className="drawer-dismiss"
          role="presentation"
          onClick={onClose}
        />
      </div>
    </dialog>
  );
}
