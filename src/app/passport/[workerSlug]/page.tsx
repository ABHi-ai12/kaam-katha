import Link from "next/link";
import { Download, ShieldAlert } from "lucide-react";
import { ensureSeeded } from "@/lib/bootstrap";
import { getReadyPrisma } from "@/lib/db";
import { toPublicPassportDto } from "@/lib/dto";
import { formatDateDisplayIST, formatINR } from "@/lib/money";

export const dynamic = "force-dynamic";

export default async function PublicPassportPage({
  params,
}: {
  params: Promise<{ workerSlug: string }>;
}) {
  await ensureSeeded();
  const prisma = await getReadyPrisma();
  const { workerSlug } = await params;

  const worker = await prisma.worker.findUnique({
    where: { publicSlug: workerSlug },
  });

  if (!worker || !worker.publicEnabled) {
    return (
      <div className="app-shell">
        <header className="app-header">
          <div className="app-header__inner">
            <div className="app-brand">
              <h1 className="app-brand__title">KaamKatha</h1>
              <p className="app-brand__tagline">Har Kaam Ka Hisaab, Ab Awaaz Ke Saath</p>
            </div>
            <Link className="btn btn--quiet" href="/">
              Open Worker App
            </Link>
          </div>
        </header>
        <main id="main" className="app-main">
          <div className="well-panel section-stack">
            <h2 className="section-head">Passport unavailable or sharing disabled</h2>
            <p className="field-help">
              This public Work Passport link does not exist or has been paused by the worker.
            </p>
            <div className="action-row">
              <Link className="btn btn--primary" href="/">
                Go to KaamKatha Home
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const allLogs = await prisma.workLog.findMany({
    where: { workerId: worker.id },
    include: {
      employer: true,
      attachments: true,
      invoice: { select: { id: true, invoiceNumber: true, status: true } },
    },
    orderBy: [{ workDate: "desc" }, { recordedAt: "desc" }, { id: "desc" }],
  });

  // Strict allowlist projection: never exposes phone, upiId, rawTranscript, or internal IDs.
  const passport = toPublicPassportDto(worker, allLogs);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header__inner">
          <div className="app-brand">
            <p className="app-brand__title">KaamKatha</p>
            <p className="app-brand__tagline">Public Work Passport</p>
          </div>
          <Link className="btn btn--quiet" href="/">
            Open Worker App
          </Link>
        </div>
      </header>

      <main id="main" className="app-main section-stack">
        <div className="ledger-entry__head">
          <div>
            <h1 className="section-head">{passport.fullName}</h1>
            <p className="field-help">
              <span>{passport.primaryTrade}</span>
              {passport.city ? <span>, {passport.city}</span> : null}
            </p>
          </div>
          <span className="status-pill">{passport.selfReportedLabel}</span>
        </div>

        <div className="kpi-strip" role="region" aria-label="Public Work Passport totals">
          <div className="kpi-cell">
            <span className="kpi-title">Total Days Worked</span>
            <span className="kpi-value">{passport.kpis.totalDaysWorked}</span>
            <span className="kpi-sub">{passport.kpis.totalRecords} logs</span>
          </div>
          <div className="kpi-cell">
            <span className="kpi-title">Agreed Wages</span>
            <span className="kpi-value">{formatINR(passport.kpis.totalAgreed)}</span>
            <span className="kpi-sub">Total kaam tay</span>
          </div>
          <div className="kpi-cell">
            <span className="kpi-title">Received + Advances</span>
            <span className="kpi-value">{formatINR(passport.kpis.totalReceived)}</span>
            <span className="kpi-sub">
              Incl. {formatINR(passport.kpis.totalAdvances)} advance
            </span>
          </div>
          <div className="kpi-cell">
            <span className="kpi-title">Pending Dues</span>
            <span className="kpi-value">{formatINR(passport.kpis.totalPending)}</span>
            <span className="kpi-sub">Baki len-den</span>
          </div>
        </div>

        <div className="action-row">
          <a
            className="btn btn--primary"
            href={`/api/passport/${encodeURIComponent(passport.publicSlug)}/pdf`}
            download
          >
            <Download size={18} aria-hidden="true" />
            <span>Download Public PDF</span>
          </a>
        </div>

        <section className="section-stack" aria-labelledby="public-skills-heading">
          <h2 id="public-skills-heading" className="sub-head">
            Recorded Skills
          </h2>
          {passport.skills.length > 0 ? (
            <div className="action-row">
              {passport.skills.map((skill) => (
                <span key={skill.name} className="skill-pill">
                  {skill.name} ({skill.count})
                </span>
              ))}
            </div>
          ) : (
            <p className="field-help">No skills listed yet.</p>
          )}
        </section>

        <section className="section-stack" aria-labelledby="public-history-heading">
          <h2 id="public-history-heading" className="sub-head">
            Work Ledger History
          </h2>
          {passport.logs.length === 0 ? (
            <p className="field-help">No public work entries recorded yet.</p>
          ) : (
            <div className="ledger-list">
              {passport.logs.map((entry, idx) => (
                <article key={`${entry.workDate}-${idx}`} className="ledger-entry">
                  <div className="ledger-entry__head">
                    <div>
                      <h3 className="sub-head">{entry.taskSummary}</h3>
                      <p className="field-help">
                        <span>{formatDateDisplayIST(entry.workDate)}</span>
                        {entry.employerName ? <span>, {entry.employerName}</span> : null}
                        {entry.location ? <span>, {entry.location}</span> : null}
                        <span>, {entry.hoursWorked} hrs</span>
                      </p>
                    </div>
                    <span className="status-pill">Self-reported</span>
                  </div>

                  {entry.skills.length > 0 ? (
                    <div className="action-row">
                      {entry.skills.map((s) => (
                        <span key={s} className="skill-pill">
                          {s}
                        </span>
                      ))}
                    </div>
                  ) : null}

                  <div className="money-grid">
                    <div className="money-cell">
                      <span className="money-cell__label">Agreed</span>
                      <span className="money-figure">{formatINR(entry.wageAgreed)}</span>
                    </div>
                    <div className="money-cell">
                      <span className="money-cell__label">Received</span>
                      <span className="money-figure">{formatINR(entry.amountReceived)}</span>
                    </div>
                    <div className="money-cell">
                      <span className="money-cell__label">Advance</span>
                      <span className="money-figure">{formatINR(entry.advanceAmount)}</span>
                    </div>
                    <div className="money-cell">
                      <span className="money-cell__label">Material</span>
                      <span className="money-figure">{formatINR(entry.materialCost)}</span>
                    </div>
                    <div className="money-cell">
                      <span className="money-cell__label">Pending</span>
                      <span className="money-figure">
                        <strong>{formatINR(entry.pendingAmount)}</strong>
                      </span>
                    </div>
                  </div>

                  {entry.attachmentUrls.length > 0 ? (
                    <div className="action-row">
                      {entry.attachmentUrls.map((url, photoIndex) => (
                        <img
                          key={url}
                          src={url}
                          alt={`${entry.taskSummary} proof ${photoIndex + 1}`}
                          width={64}
                          height={64}
                          className="thumb-img"
                        />
                      ))}
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          )}
        </section>

        <footer className="well-panel--warn well-panel section-stack">
          <p className="field-help">
            <ShieldAlert size={16} aria-hidden="true" className="inline-icon" />
            <strong>{passport.selfReportedLabel}:</strong> Generated from worker-recorded entries
            on {formatDateDisplayIST(passport.generatedAt)}. Private phone numbers, UPI IDs, and
            raw voice transcripts are omitted from public views.
          </p>
        </footer>
      </main>
    </div>
  );
}
