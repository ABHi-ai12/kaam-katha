<p align="center">
  <img src="public/logo.svg" alt="KaamKatha — Har Kaam Ka Hisaab, Ab Awaaz Ke Saath" width="420" />
</p>

<p align="center">
  <strong>Mobile-first, voice-first Hinglish work ledger, portable Work Passport, and invoice reminder app for India's informal workforce.</strong>
</p>

<p align="center">
  Next.js 15 &middot; React 19 &middot; TypeScript &middot; Prisma 6 &middot; SQLite &middot; Tailwind CSS v4 &middot; jsPDF &middot; Vitest
</p>

---

## Core Capabilities

| Pillar | Purpose | Key Files |
| --- | --- | --- |
| **Bol Kar Likhein** | Parse Hinglish voice notes (numbers, mid-sentence corrections, negations, IST dates) into editable attendance & integer-rupee ledger records with original transcript preserved | `src/components/VoiceWorkLogTab.tsx`, `src/lib/parser.ts`, `src/app/api/parse-voice/route.ts`, `src/app/api/records/route.ts` |
| **Mera Kaam Passport** | Track days worked, agreed wages, advances/receipts (never double-counted), separate material costs, multi-page PDF exports, and privacy-filtered public passport links (`/passport/[slug]`) | `src/components/WorkPassportTab.tsx`, `src/app/passport/[workerSlug]/page.tsx`, `src/lib/dto.ts`, `src/lib/pdf.ts` |
| **Bill & Yaad Dilaayein** | Match unbilled logs by contractor, generate non-duplicated itemized invoices (`409` conflict guard), export single-page PDFs, open pre-filled WhatsApp `wa.me` reminders, and record partial/paid/disputed updates | `src/components/InvoiceReminderTab.tsx`, `src/app/api/invoices/route.ts`, `src/app/api/invoices/[id]/route.ts` |

---

## Repository Structure

```text
kaamkatha/
├── .github/workflows/ci.yml      # GitHub Actions: typecheck, lint, test, seed & app build
├── prisma/
│   ├── schema.prisma             # 5-table SQLite schema (workers, employers, work_logs, invoices, attachments)
│   └── seed.ts                   # Idempotent 4-persona demo seed & --reset CLI
├── public/
│   ├── icon.svg                  # PWA / favicon mark
│   └── logo.svg                  # Horizontal brand wordmark
├── src/
│   ├── app/
│   │   ├── api/                  # Route handlers (parse-voice, workers, records, passport, invoices, uploads, PDFs)
│   │   ├── passport/[workerSlug]/# Privacy-filtered public Work Passport SSR route
│   │   ├── layout.tsx            # Root typography & metadata
│   │   └── page.tsx              # App entry shell
│   ├── components/               # 3-tab mobile UI shell, accessible <dialog> drawer & modals
│   └── lib/                      # Deterministic Hinglish parser, optional LLM adapter, cursor pagination, money, PDF, storage
├── tests/                        # Vitest unit, PDF, and isolated SQLite API integration tests
├── .dockerignore
├── .env.example                  # Safe sample environment variables (no secrets)
├── .gitattributes
├── .gitignore
├── Dockerfile                    # Multi-stage standalone Docker image
├── docker-compose.yml            # Persistent /app/data volume & healthcheck
├── docker-entrypoint.sh          # Schema push, seed check & server startup
└── vitest.config.ts
```

---

## Run Locally

```bash
npm install
npm run db:push
npm run db:seed
npm run dev
```

Open `http://localhost:3000`. Reset seeded demo data anytime with:

```bash
npx tsx prisma/seed.ts --reset
```

---

## Run with Docker

```bash
cp .env.example .env
docker compose up --build
```

- Persists `/app/data` (`kaamkatha.db` and `/app/data/uploads`) in the `kaamkatha_data` named volume.
- Runs `prisma db push --skip-generate` and idempotent `node prisma/seed.cjs` before starting Next.js standalone on port `3000`.
- `docker build` requires outbound HTTPS access for `npm ci` and `next/font/google`.

---

## Wispr Flow Dictation & Privacy Boundaries

- **Voice Input & Zero-Mic Fallback:** Focus the Hinglish transcript input in **Bol Kar Likhein** or **Bill & Yaad Dilaayein**, dictate using OS-level **Wispr Flow**, or use keyboard entry and the 1-tap **Load Sample** phrase chips.
- **Wispr Flow MCP Clarification:** Wispr Flow's MCP server is optional read-only developer Notetaker context only; KaamKatha never depends on it for speech capture and never transmits worker ledger records to it.
- **Public Link Privacy:** Public `/passport/[workerSlug]` JSON/HTML/PDF views strip private phone numbers, UPI IDs, internal record IDs, and raw transcripts, displaying a **Worker-recorded (Self-reported)** notice.

---

## Environment Variables (`.env.example`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `file:./data/kaamkatha.db` (`file:/app/data/kaamkatha.db` in Docker) | SQLite database location |
| `STORAGE_DIR` | `./data/uploads` (`/app/data/uploads` in Docker) | Local raster receipt image directory |
| `PORT` | `3000` | HTTP server port |
| `OPENAI_API_KEY` | *(optional)* | Optional server-side LLM Hinglish extraction fallback; deterministic parser runs with zero keys |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | Optional OpenAI-compatible API base URL |
| `OPENAI_MODEL` | `gpt-4o-mini` | Model used only when `OPENAI_API_KEY` is configured |

---

## Verification

```bash
npx tsc --noEmit
npm run lint
npm test
npm run build:seed && npm run build
```

---

## License

Licensed under the [MIT License](LICENSE).
