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
        throw new Error(payload.error || "Share link update nahi ho paya.");
      }
      const updated = payload.worker ?? (payload.id ? (payload as WorkerDto) : null);
      if (updated) {
        onWorkerUpdated(updated);
        onAnnounce(
          action === "regenerate"
            ? `Naya share link ban gaya: ${updated.publicSlug}`
            : updated.publicEnabled
              ? "Mera Kaam Share Link chalu ho gaya"
              : "Mera Kaam Share Link band ho gaya",
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Share link update nahi ho paya.";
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
      onAnnounce("Public link copy ho gaya");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onAnnounce(`Share link: ${shareUrl}`);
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
        <aside ref={sheetRef} className="drawer-sheet" aria-label="Meri profile aur settings">
          <div className="ledger-entry__head">
            <h2 id="drawer-title" className="section-head">
              Meri Profile aur Settings
            </h2>
            <button
              type="button"
              className="icon-btn"
              onClick={onClose}
              aria-label="Menu band karein"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>

          <section className="drawer-section" aria-labelledby="drawer-persona-head">
            <h3 id="drawer-persona-head" className="sub-head">
              Demo Kaamgar Badlein
            </h3>
            <details className="details-box">
              <summary>Profile Chunein (Demo)</summary>
              <div className="details-box__body">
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
                            {typeof w.workLogCount === "number" ? ` (${w.workLogCount} kaam)` : ""}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </details>
          </section>

          <section className="drawer-section" aria-labelledby="drawer-share-head">
            <h3 id="drawer-share-head" className="sub-head">
              Mera Kaam Share Link
            </h3>
            <p className="field-help">
              Status:{" "}
              <strong>
                {activeWorker.publicEnabled ? "Link Chalu Hai" : "Link Band Hai"}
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
                  <progress className="loading-spinner" aria-label="Link badal rahe hain" />
                ) : null}
                <span>
                  {activeWorker.publicEnabled ? "Link Band Karein" : "Link Chalu Karein"}
                </span>
              </button>
              <button
                type="button"
                className="btn btn--quiet"
                disabled={slugBusy}
                onClick={() => handleSlugAction("regenerate")}
              >
                <RefreshCw size={16} aria-hidden="true" />
                <span>Naya Link Banayein</span>
              </button>
            </div>

            <div className="action-row">
              <button type="button" className="btn btn--quiet" onClick={handleCopyShareLink}>
                {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                <span>{copied ? "Link Copy Ho Gaya" : "Link Copy Karein"}</span>
              </button>
              <a
                className="btn btn--quiet"
                href={`/passport/${activeWorker.publicSlug}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={16} aria-hidden="true" />
                <span>Public Page Dekhein</span>
              </a>
            </div>

            <p className="field-help field-help--error" role="alert">
              {slugError || ""}
            </p>
          </section>

          <section className="drawer-section" aria-labelledby="drawer-wispr-head">
            <h3 id="drawer-wispr-head" className="sub-head">
              Awaaz se Kaise Likhein
            </h3>
            <p className="field-help">
              Mic button dabayein ya text box pe tap karke Wispr Flow se Hindi/Hinglish mein bolein.
            </p>
            <p className="field-help">
              Bolne ke baad kaam, tareekh aur rupaye ki details khud bhar jayengi, jinhe aap save
              karne se pehle badal sakte hain.
            </p>
          </section>

          <section className="drawer-section" aria-labelledby="drawer-trust-head">
            <h3 id="drawer-trust-head" className="sub-head">
              <ShieldAlert size={18} aria-hidden="true" className="inline-icon" />
              Zaroori Baat
            </h3>
            <p className="field-help">
              Yeh aapka khud ka likha hua kaam aur hisaab hai.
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
