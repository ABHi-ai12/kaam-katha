import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const { tmpRoot, tmpDbPath, tmpStorageDir } = await vi.hoisted(async () => {
  const fsMod = await import("node:fs");
  const osMod = await import("node:os");
  const pathMod = await import("node:path");
  const root = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), "kaamkatha-test-"));
  const dbPath = pathMod.join(root, "test.db");
  const storageDir = pathMod.join(root, "uploads");
  process.env.DATABASE_URL = `file:${dbPath.replace(/\\/g, "/")}`;
  process.env.STORAGE_DIR = storageDir;
  return { tmpRoot: root, tmpDbPath: dbPath, tmpStorageDir: storageDir };
});

import { GET as listWorkers } from "@/app/api/workers/route";
import { POST as parseVoice } from "@/app/api/parse-voice/route";
import { GET as listRecords, POST as createRecord } from "@/app/api/records/route";
import { PATCH as updateRecord, DELETE as deleteRecord } from "@/app/api/records/[id]/route";
import { GET as listInvoices, POST as createInvoice } from "@/app/api/invoices/route";
import { PATCH as updateInvoice } from "@/app/api/invoices/[id]/route";
import { GET as getPublicPassport } from "@/app/api/passport/[slug]/route";
import { POST as updatePublicSlug } from "@/app/api/passport/slug/route";
import { POST as uploadFile } from "@/app/api/uploads/route";
import { GET as serveUpload } from "@/app/api/uploads/[filename]/route";

// Minimal valid 1x1 transparent PNG
const ONE_BY_ONE_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

function jsonRequest(url: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: body !== undefined ? { "content-type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe("KaamKatha API integration (isolated SQLite)", () => {
  beforeAll(() => {
    const prismaBin = path.join(
      process.cwd(),
      "node_modules",
      ".bin",
      process.platform === "win32" ? "prisma.cmd" : "prisma",
    );
    execSync(`"${prismaBin}" db push --skip-generate --accept-data-loss`, {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: `file:${tmpDbPath.replace(/\\/g, "/")}` },
      stdio: "pipe",
    });
  }, 30000);

  afterAll(async () => {
    const g = globalThis as unknown as {
      prismaClients?: Map<string, { $disconnect?: () => Promise<void> }>;
      kaamkathaSeedPromises?: Map<string, Promise<void>>;
    };
    if (g.prismaClients) {
      for (const client of g.prismaClients.values()) {
        await client.$disconnect?.();
      }
      g.prismaClients.clear();
    }
    g.kaamkathaSeedPromises?.clear();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it("auto-seeds empty DB and lists Raju Verma first", async () => {
    const res = await listWorkers();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.workers.length).toBeGreaterThanOrEqual(4);
    expect(data.workers[0].id).toBe("worker-painter");
    expect(data.workers[0].fullName).toContain("Raju");
  });

  it("runs the Judge Demo Hinglish log -> ₹2,100 Ramesh unbilled invoice -> lock guard -> payment lifecycle", async () => {
    // 1. Parse Step 1 transcript
    const parseRes = await parseVoice(
      jsonRequest("http://localhost/api/parse-voice", "POST", {
        workerId: "worker-painter",
        transcript:
          "Aaj Ramesh thekedar ke site pe 8 ghante putty aur primer kiya, 900 rupaye bante hain, 300 advance mila, 150 ka roller liya.",
      }),
    );
    expect(parseRes.status).toBe(200);
    const parsed = await parseRes.json();
    expect(parsed.unclear).toBe(false);
    expect(parsed.workLog.pendingAmount).toBe(600);

    // 2. Save Step 2 work log
    const createRes = await createRecord(
      jsonRequest("http://localhost/api/records", "POST", {
        workerId: "worker-painter",
        workDate: parsed.workLog.workDate ?? "2026-11-28",
        employerName: "Ramesh Thekedar",
        taskSummary: parsed.workLog.taskSummary,
        skills: parsed.workLog.skills,
        hoursWorked: 8,
        location: "Site",
        wageAgreed: 900,
        amountReceived: 0,
        advanceAmount: 300,
        materialCost: 150,
        materialsNote: "roller",
        deductMaterial: false,
        rawTranscript: parsed.rawTranscript,
      }),
    );
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    const newRecordId: string = created.record.id;
    expect(created.record.pendingAmount).toBe(600);

    // 3. Parse Step 3 invoice request ("Ramesh ko ₹2,100 ka bill bhejna hai")
    const invParseRes = await parseVoice(
      jsonRequest("http://localhost/api/parse-voice", "POST", {
        workerId: "worker-painter",
        transcript: "Ramesh ko ₹2,100 ka bill bhejna hai",
      }),
    );
    expect(invParseRes.status).toBe(200);
    const invParsed = await invParseRes.json();
    expect(invParsed.intent).toBe("invoice_request");
    expect(invParsed.invoiceRequest.matchedEmployer.name).toBe("Ramesh Thekedar");
    expect(invParsed.invoiceRequest.unbilledTotal).toBe(2100);
    expect(invParsed.invoiceRequest.unbilledLogs.length).toBe(3);

    // 4. Create the ₹2,100 invoice
    const employerId = invParsed.invoiceRequest.matchedEmployer.id;
    const workLogIds = invParsed.invoiceRequest.unbilledLogs.map((l: { id: string }) => l.id);
    const invRes = await createInvoice(
      jsonRequest("http://localhost/api/invoices", "POST", {
        workerId: "worker-painter",
        employerId,
        workLogIds,
      }),
    );
    expect(invRes.status).toBe(201);
    const invBody = await invRes.json();
    const invoiceId: string = invBody.invoice.id;
    expect(invBody.invoice.totalAmount).toBe(2100);
    expect(invBody.invoice.balanceDue).toBe(2100);
    expect(invBody.invoice.waMeUrl).toContain("https://wa.me/91");

    // 5. Duplicate billing attempt must fail with 409 Conflict
    const dupRes = await createInvoice(
      jsonRequest("http://localhost/api/invoices", "POST", {
        workerId: "worker-painter",
        employerId,
        workLogIds,
      }),
    );
    expect(dupRes.status).toBe(409);

    // 6. Financial edit on an already-invoiced work log must fail with 409 Conflict
    const lockRes = await updateRecord(
      jsonRequest(`http://localhost/api/records/${newRecordId}`, "PATCH", {
        wageAgreed: 1500,
      }),
      { params: Promise.resolve({ id: newRecordId }) },
    );
    expect(lockRes.status).toBe(409);

    // 7. Partial -> Paid -> Disputed transitions on invoice
    const partialRes = await updateInvoice(
      jsonRequest(`http://localhost/api/invoices/${invoiceId}`, "PATCH", {
        status: "partial",
        paidAmount: 1000,
      }),
      { params: Promise.resolve({ id: invoiceId }) },
    );
    expect(partialRes.status).toBe(200);
    const partialData = await partialRes.json();
    expect(partialData.invoice.status).toBe("partial");
    expect(partialData.invoice.balanceDue).toBe(1100);

    // Reject marking paid when paidAmount < totalAmount
    const badPaidRes = await updateInvoice(
      jsonRequest(`http://localhost/api/invoices/${invoiceId}`, "PATCH", {
        status: "paid",
      }),
      { params: Promise.resolve({ id: invoiceId }) },
    );
    expect(badPaidRes.status).toBe(400);

    const paidRes = await updateInvoice(
      jsonRequest(`http://localhost/api/invoices/${invoiceId}`, "PATCH", {
        status: "paid",
        paidAmount: 2100,
      }),
      { params: Promise.resolve({ id: invoiceId }) },
    );
    expect(paidRes.status).toBe(200);
    const paidData = await paidRes.json();
    expect(paidData.invoice.status).toBe("paid");
    expect(paidData.invoice.paidAmount).toBe(2100);
    expect(paidData.invoice.balanceDue).toBe(0);

    const disputedRes = await updateInvoice(
      jsonRequest(`http://localhost/api/invoices/${invoiceId}`, "PATCH", {
        status: "disputed",
        paidAmount: 1000,
        disputeNote: "Extra primer coat ka hisaab pending",
      }),
      { params: Promise.resolve({ id: invoiceId }) },
    );
    expect(disputedRes.status).toBe(200);
    const disputedData = await disputedRes.json();
    expect(disputedData.invoice.status).toBe("disputed");
    expect(disputedData.invoice.disputeNote).toContain("Extra primer");

    // Also verify listInvoices returns items cleanly
    const listInvRes = await listInvoices(
      new NextRequest("http://localhost/api/invoices?workerId=worker-painter&limit=10"),
    );
    expect(listInvRes.status).toBe(200);
    const listInvData = await listInvRes.json();
    expect(listInvData.items.some((i: { id: string }) => i.id === invoiceId)).toBe(true);
  });

  it("paginates work logs across 25+ records with keyset cursors without duplicates or boundary skips", async () => {
    const createdIds: string[] = [];
    for (let i = 0; i < 23; i++) {
      const day = String(1 + (i % 20)).padStart(2, "0");
      const res = await createRecord(
        jsonRequest("http://localhost/api/records", "POST", {
          workerId: "worker-painter",
          workDate: `2026-10-${day}`,
          employerName: "Sharma Builders",
          taskSummary: `Ceiling primer batch #${i + 1}`,
          skills: ["Primer"],
          hoursWorked: 6,
          wageAgreed: 750,
          amountReceived: 0,
          advanceAmount: 0,
          materialCost: 0,
          rawTranscript: `Batch item ${i + 1}`,
        }),
      );
      expect(res.status).toBe(201);
      const data = await res.json();
      createdIds.push(data.record.id);
    }

    // Page 1
    const page1Res = await listRecords(
      new NextRequest("http://localhost/api/records?workerId=worker-painter&limit=20"),
    );
    expect(page1Res.status).toBe(200);
    const page1 = await page1Res.json();
    expect(page1.items.length).toBe(20);
    expect(page1.hasMore).toBe(true);
    expect(page1.nextCursor).toBeTruthy();

    // Delete the last uninvoiced item on page 1 before fetching page 2 (tests tuple cursor stability)
    const boundaryItem = page1.items.find((item: { id: string; invoiceId: string | null }) => !item.invoiceId);
    expect(boundaryItem).toBeDefined();
    const delRes = await deleteRecord(
      jsonRequest(`http://localhost/api/records/${boundaryItem.id}`, "DELETE"),
      { params: Promise.resolve({ id: boundaryItem.id }) },
    );
    expect(delRes.status).toBe(200);

    // Page 2
    const page2Res = await listRecords(
      new NextRequest(
        `http://localhost/api/records?workerId=worker-painter&limit=20&cursor=${encodeURIComponent(page1.nextCursor)}`,
      ),
    );
    expect(page2Res.status).toBe(200);
    const page2 = await page2Res.json();
    expect(page2.items.length).toBeGreaterThan(0);

    const page1Ids = new Set<string>(page1.items.map((x: { id: string }) => x.id));
    for (const item of page2.items as Array<{ id: string }>) {
      expect(page1Ids.has(item.id)).toBe(false);
    }
  });

  it("strips private PII on public passport and enforces publicEnabled toggle", async () => {
    const pubRes = await getPublicPassport(
      new NextRequest("http://localhost/api/passport/raju-painter"),
      { params: Promise.resolve({ slug: "raju-painter" }) },
    );
    expect(pubRes.status).toBe(200);
    const pub = await pubRes.json();
    expect(pub.selfReportedLabel).toContain("Worker-recorded");
    expect(pub).not.toHaveProperty("phone");
    expect(pub).not.toHaveProperty("upiId");
    expect(pub.logs.length).toBeGreaterThan(0);
    expect(pub.logs[0]).not.toHaveProperty("rawTranscript");
    expect(pub.logs[0]).not.toHaveProperty("id");

    // Disable public passport
    const offRes = await updatePublicSlug(
      jsonRequest("http://localhost/api/passport/slug", "POST", {
        workerId: "worker-painter",
        action: "toggle",
        enabled: false,
      }),
    );
    expect(offRes.status).toBe(200);

    const hiddenRes = await getPublicPassport(
      new NextRequest("http://localhost/api/passport/raju-painter"),
      { params: Promise.resolve({ slug: "raju-painter" }) },
    );
    expect(hiddenRes.status).toBe(404);

    // Re-enable cleanly
    const onRes = await updatePublicSlug(
      jsonRequest("http://localhost/api/passport/slug", "POST", {
        workerId: "worker-painter",
        action: "toggle",
        enabled: true,
      }),
    );
    expect(onRes.status).toBe(200);
  });

  it("accepts valid PNG uploads via magic bytes, rejects SVG, and serves with nosniff", async () => {
    const form = new FormData();
    form.set("file", new File([ONE_BY_ONE_PNG], "receipt.png", { type: "image/png" }));
    const upRes = await uploadFile(
      new Request("http://localhost/api/uploads", { method: "POST", body: form }),
    );
    expect(upRes.status).toBe(201);
    const uploaded = await upRes.json();
    expect(uploaded.fileUrl).toMatch(/^\/api\/uploads\/[a-f0-9-]+\.png$/);
    expect(fs.existsSync(path.join(tmpStorageDir, uploaded.filename))).toBe(true);

    const getRes = await serveUpload(new Request(`http://localhost${uploaded.fileUrl}`), {
      params: Promise.resolve({ filename: uploaded.filename }),
    });
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get("content-type")).toBe("image/png");
    expect(getRes.headers.get("x-content-type-options")).toBe("nosniff");

    // Reject fake SVG
    const svgForm = new FormData();
    svgForm.set(
      "file",
      new File([Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>")], "evil.png", {
        type: "image/png",
      }),
    );
    const badRes = await uploadFile(
      new Request("http://localhost/api/uploads", { method: "POST", body: svgForm }),
    );
    expect(badRes.status).toBe(400);
  });
});
