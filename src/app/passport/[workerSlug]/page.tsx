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
              <p className="app-brand__tagline">Public Kaam Ka Hisaab</p>
            </div>
            <Link className="btn btn--quiet" href="/">
              App Kholein
            </Link>
          </div>
        </header>
        <main id="main" className="app-main">
          <div className="well-panel section-stack">
            <h2 className="section-head">Yeh passport upalabdh nahi hai</h2>
            <p className="field-help">
              Yeh public link nahi mila ya kaamgar ne abhi band kar rakha hai.
            </p>
            <div className="action-row">
              <Link className="btn btn--primary" href="/">
                KaamKatha Kholein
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
            <p className="app-brand__tagline">Public Kaam Ka Hisaab</p>
          </div>
          <Link className="btn btn--quiet" href="/">
            App Kholein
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

        <div className="hero-balance" role="region" aria-label="Hisaab ka khulaasa">
          <div className="hero-balance__main">
            <span className="hero-balance__label">Total Baki</span>
            <span className="hero-balance__amount">{formatINR(passport.kpis.totalPending)}</span>
          </div>
          <div className="hero-balance__sub">
            <div className="hero-balance__stat">
              <span className="hero-balance__stat-label">Total Kamayi</span>
              <span className="hero-balance__stat-value">
                {formatINR(passport.kpis.totalAgreed)}
              </span>
            </div>
            <div className="hero-balance__stat">
              <span className="hero-balance__stat-label">Din Kaam Kiya</span>
              <span className="hero-balance__stat-value">{passport.kpis.totalDaysWorked}</span>
            </div>
          </div>
        </div>

        <div className="action-row">
          <a
            className="btn btn--primary"
            href={`/api/passport/${encodeURIComponent(passport.publicSlug)}/pdf`}
            download
          >
            <Download size={18} aria-hidden="true" />
            <span>PDF Download</span>
          </a>
        </div>

        <details className="details-box">
          <summary>Hunar ({passport.skills.length})</summary>
          <div className="details-box__body">
            {passport.skills.length > 0 ? (
              <div className="action-row">
                {passport.skills.map((skill) => (
                  <span key={skill.name} className="skill-pill">
                    {skill.name} ({skill.count})
                  </span>
                ))}
              </div>
            ) : (
              <p className="field-help">Abhi koi hunar nahi hai.</p>
            )}
          </div>
        </details>

        <section className="section-stack" aria-labelledby="public-history-heading">
          <h2 id="public-history-heading" className="sub-head">
            Kaam ka Hisaab
          </h2>
          {passport.logs.length === 0 ? (
            <p className="field-help">Abhi koi kaam ka record nahi hai.</p>
          ) : (
            <div className="ledger-list">
              {passport.logs.map((entry, idx) => (
                <article key={`${entry.workDate}-${idx}`} className="entry-row">
                  <div className="entry-row__top">
                    <div className="entry-row__main">
                      <h3 className="entry-row__title">{entry.taskSummary}</h3>
                      <p className="entry-row__meta">
                        <span>{formatDateDisplayIST(entry.workDate)}</span>
                        {entry.employerName ? <span>, {entry.employerName}</span> : null}
                        {entry.location ? <span>, {entry.location}</span> : null}
                      </p>
                    </div>
                    <div className="entry-row__aside">
                      <span className="entry-row__balance">
                        <strong>Baki: {formatINR(entry.pendingAmount)}</strong>
                      </span>
                    </div>
                  </div>

                  {entry.attachmentUrls.length > 0 ? (
                    <div className="action-row">
                      {entry.attachmentUrls.map((url, photoIndex) => (
                        <img
                          key={url}
                          src={url}
                          alt={`${entry.taskSummary} photo ${photoIndex + 1}`}
                          width={64}
                          height={64}
                          className="thumb-img"
                        />
                      ))}
                    </div>
                  ) : null}

                  <details className="details-box">
                    <summary>Puri detail dekhein</summary>
                    <div className="details-box__body">
                      <div className="summary-strip">
                        <div className="summary-strip__row">
                          <span className="summary-strip__label">Tay</span>
                          <span className="summary-strip__value">
                            {formatINR(entry.wageAgreed)}
                          </span>
                        </div>
                        <div className="summary-strip__row">
                          <span className="summary-strip__label">Mila</span>
                          <span className="summary-strip__value">
                            {formatINR(entry.amountReceived)}
                          </span>
                        </div>
                        <div className="summary-strip__row">
                          <span className="summary-strip__label">Advance</span>
                          <span className="summary-strip__value">
                            {formatINR(entry.advanceAmount)}
                          </span>
                        </div>
                        <div className="summary-strip__row">
                          <span className="summary-strip__label">Samaan</span>
                          <span className="summary-strip__value">
                            {formatINR(entry.materialCost)}
                          </span>
                        </div>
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

                      <p className="field-help">{entry.hoursWorked} ghante kaam</p>
                    </div>
                  </details>
                </article>
              ))}
            </div>
          )}
        </section>

        <footer className="well-panel--warn well-panel section-stack">
          <p className="field-help">
            <ShieldAlert size={16} aria-hidden="true" className="inline-icon" />
            <strong>{passport.selfReportedLabel}:</strong> Yeh kaamgar ka khud ka likha hisaab hai
            (tarikh {formatDateDisplayIST(passport.generatedAt)}). Phone number, UPI ID aur boli
            gayi baatein yahan nahi dikhayi jaati.
          </p>
        </footer>
      </main>
    </div>
  );
}
