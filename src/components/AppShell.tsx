"use client";

import { useCallback, useState } from "react";
import { FileCheck2, Menu, Mic, ReceiptIndianRupee, User } from "lucide-react";
import type {
  InvoiceDto,
  PaginatedResponse,
  PassportSummaryDto,
  WorkLogDto,
  WorkerDto,
} from "@/lib/types";
import { InvoiceReminderTab } from "./InvoiceReminderTab";
import { NavigationDrawer } from "./NavigationDrawer";
import { type InvoicePrefill, VoiceWorkLogTab } from "./VoiceWorkLogTab";
import { WorkPassportTab } from "./WorkPassportTab";

export type AppTabId = "log" | "passport" | "bills";

interface AppShellProps {
  initialTab: AppTabId;
  initialWorkers: WorkerDto[];
  initialPassport: PassportSummaryDto;
  initialUnbilledLogs: WorkLogDto[];
  initialInvoices: InvoiceDto[];
  initialInvoicesNextCursor: string | null;
  initialInvoicesHasMore: boolean;
}

export function AppShell({
  initialTab,
  initialWorkers,
  initialPassport,
  initialUnbilledLogs,
  initialInvoices,
  initialInvoicesNextCursor,
  initialInvoicesHasMore,
}: AppShellProps) {
  const [activeTab, setActiveTab] = useState<AppTabId>(initialTab);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const [workers, setWorkers] = useState<WorkerDto[]>(initialWorkers);
  const [passport, setPassport] = useState<PassportSummaryDto>(initialPassport);
  const [unbilledLogs, setUnbilledLogs] = useState<WorkLogDto[]>(initialUnbilledLogs);
  const [invoices, setInvoices] = useState<InvoiceDto[]>(initialInvoices);
  const [invoicesCursor, setInvoicesCursor] = useState<string | null>(initialInvoicesNextCursor);
  const [invoicesHasMore, setInvoicesHasMore] = useState<boolean>(initialInvoicesHasMore);

  const [switchingWorker, setSwitchingWorker] = useState(false);
  const [invoicePrefill, setInvoicePrefill] = useState<InvoicePrefill | null>(null);

  const syncUrl = useCallback((tab: AppTabId, workerSlug: string) => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.set("tab", tab);
    url.searchParams.set("worker", workerSlug);
    window.history.replaceState(null, "", url.toString());
  }, []);

  const handleSelectTab = useCallback(
    (tab: AppTabId) => {
      setActiveTab(tab);
      syncUrl(tab, passport.worker.publicSlug);
    },
    [passport.worker.publicSlug, syncUrl],
  );

  const refreshWorkerBundle = useCallback(async (workerId: string) => {
    const [passportRes, unbilledRes, invoicesRes, workersRes] = await Promise.all([
      fetch(`/api/passport?workerId=${encodeURIComponent(workerId)}&limit=20`),
      fetch(`/api/records?workerId=${encodeURIComponent(workerId)}&unbilledOnly=true&limit=50`),
      fetch(`/api/invoices?workerId=${encodeURIComponent(workerId)}&limit=20`),
      fetch("/api/workers"),
    ]);

    if (passportRes.ok) {
      const nextPassport = (await passportRes.json()) as PassportSummaryDto;
      setPassport(nextPassport);
    }
    if (unbilledRes.ok) {
      const nextUnbilled = (await unbilledRes.json()) as PaginatedResponse<WorkLogDto>;
      setUnbilledLogs(nextUnbilled.items);
    }
    if (invoicesRes.ok) {
      const nextInvoices = (await invoicesRes.json()) as PaginatedResponse<InvoiceDto>;
      setInvoices(nextInvoices.items);
      setInvoicesCursor(nextInvoices.nextCursor);
      setInvoicesHasMore(nextInvoices.hasMore);
    }
    if (workersRes.ok) {
      const { workers: list } = (await workersRes.json()) as { workers?: WorkerDto[] };
      if (list && list.length > 0) setWorkers(list);
    }
  }, []);

  async function handleSelectWorker(workerId: string) {
    if (workerId === passport.worker.id) return;
    setSwitchingWorker(true);
    try {
      await refreshWorkerBundle(workerId);
      const chosen = workers.find((w) => w.id === workerId);
      if (chosen) {
        syncUrl(activeTab, chosen.publicSlug);
        setAnnouncement(`Switched worker profile to ${chosen.fullName}`);
      }
    } finally {
      setSwitchingWorker(false);
    }
  }

  function handleWorkerUpdated(updated: WorkerDto) {
    setWorkers((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
    if (passport.worker.id === updated.id) {
      setPassport((prev) => ({ ...prev, worker: updated }));
      syncUrl(activeTab, updated.publicSlug);
    }
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header__inner">
          <div className="app-header__left">
            <button
              type="button"
              className="icon-btn"
              aria-label="Open menu and worker switcher"
              aria-expanded={drawerOpen}
              aria-controls="kaamkatha-drawer"
              onClick={() => setDrawerOpen(true)}
            >
              <Menu size={20} aria-hidden="true" />
            </button>
            <div className="app-brand">
              <h1 className="app-brand__title">KaamKatha</h1>
              <p className="app-brand__tagline">Har Kaam Ka Hisaab, Ab Awaaz Ke Saath</p>
            </div>
          </div>

          <button
            type="button"
            className="worker-chip"
            aria-label={`Active worker ${passport.worker.fullName}, open switcher`}
            onClick={() => setDrawerOpen(true)}
          >
            <User size={16} aria-hidden="true" />
            <span>{passport.worker.fullName}</span>
          </button>
        </div>
      </header>

      <main id="main" className="app-main">
        <div className="visually-hidden" role="status" aria-live="polite">
          {announcement}
        </div>

        {switchingWorker ? (
          <div className="well-panel action-row" role="status">
            <progress className="loading-spinner" aria-label="Switching worker profile" />
            <span>Loading worker ledger…</span>
          </div>
        ) : null}

        <div
          id="panel-log"
          role="tabpanel"
          aria-labelledby="tab-log"
          hidden={activeTab !== "log"}
        >
          <VoiceWorkLogTab
            worker={passport.worker}
            employers={passport.employers}
            onRecordSaved={async () => {
              await refreshWorkerBundle(passport.worker.id);
            }}
            onOpenBillingPrefill={(prefill) => {
              setInvoicePrefill(prefill);
              handleSelectTab("bills");
            }}
            onOpenPassport={() => handleSelectTab("passport")}
            onAnnounce={setAnnouncement}
          />
        </div>

        <div
          id="panel-passport"
          role="tabpanel"
          aria-labelledby="tab-passport"
          hidden={activeTab !== "passport"}
        >
          <WorkPassportTab
            worker={passport.worker}
            kpis={passport.kpis}
            skills={passport.skills}
            employers={passport.employers}
            initialRecords={passport.records}
            initialNextCursor={passport.nextCursor}
            initialHasMore={passport.hasMore}
            onDataChanged={async () => {
              await refreshWorkerBundle(passport.worker.id);
            }}
            onGoToLog={() => handleSelectTab("log")}
            onAnnounce={setAnnouncement}
          />
        </div>

        <div
          id="panel-bills"
          role="tabpanel"
          aria-labelledby="tab-bills"
          hidden={activeTab !== "bills"}
        >
          <InvoiceReminderTab
            worker={passport.worker}
            employers={passport.employers}
            initialUnbilledLogs={unbilledLogs}
            initialAllLogs={passport.records}
            initialInvoices={invoices}
            initialNextCursor={invoicesCursor}
            initialHasMore={invoicesHasMore}
            prefill={invoicePrefill}
            onConsumePrefill={() => setInvoicePrefill(null)}
            onDataChanged={async () => {
              await refreshWorkerBundle(passport.worker.id);
            }}
            onAnnounce={setAnnouncement}
          />
        </div>
      </main>

      <nav className="bottom-tabs" aria-label="Primary sections">
        <div className="bottom-tabs__inner" role="tablist">
          <button
            id="tab-log"
            type="button"
            role="tab"
            className="tab-btn"
            aria-selected={activeTab === "log"}
            aria-controls="panel-log"
            onClick={() => handleSelectTab("log")}
          >
            <Mic size={18} aria-hidden="true" />
            <span>Bol Kar Likhein</span>
          </button>

          <button
            id="tab-passport"
            type="button"
            role="tab"
            className="tab-btn"
            aria-selected={activeTab === "passport"}
            aria-controls="panel-passport"
            onClick={() => handleSelectTab("passport")}
          >
            <FileCheck2 size={18} aria-hidden="true" />
            <span>Mera Kaam Passport</span>
          </button>

          <button
            id="tab-bills"
            type="button"
            role="tab"
            className="tab-btn"
            aria-selected={activeTab === "bills"}
            aria-controls="panel-bills"
            onClick={() => handleSelectTab("bills")}
          >
            <ReceiptIndianRupee size={18} aria-hidden="true" />
            <span>Bill & Yaad Dilaayein</span>
          </button>
        </div>
      </nav>

      <NavigationDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        workers={workers}
        activeWorker={passport.worker}
        onSelectWorker={handleSelectWorker}
        onWorkerUpdated={handleWorkerUpdated}
        onAnnounce={setAnnouncement}
      />
    </div>
  );
}
