import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/bootstrap";
import { getReadyPrisma } from "@/lib/db";
import { toWorkerDto } from "@/lib/dto";
import { slugActionSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

function slugifyPart(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 18);
}

export async function POST(request: Request) {
  await ensureSeeded();
  const prisma = await getReadyPrisma();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = slugActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed." },
      { status: 400 },
    );
  }

  const { workerId, action, enabled } = parsed.data;
  const worker = await prisma.worker.findUnique({ where: { id: workerId } });
  if (!worker) {
    return NextResponse.json({ error: "Worker not found." }, { status: 404 });
  }

  if (action === "toggle") {
    const nextEnabled = enabled ?? !worker.publicEnabled;
    const updated = await prisma.worker.update({
      where: { id: workerId },
      data: { publicEnabled: nextEnabled },
      include: { _count: { select: { workLogs: true, invoices: true } } },
    });
    return NextResponse.json({ worker: toWorkerDto(updated) }, { status: 200 });
  }

  const first = slugifyPart(worker.fullName.split(/\s+/)[0] || "worker");
  const trade = slugifyPart(worker.primaryTrade.split(/\s+/)[0] || "kaam");

  for (let attempt = 0; attempt < 5; attempt++) {
    const suffix = crypto.randomBytes(2).toString("hex");
    const candidate = `${first}-${trade}-${suffix}`;
    try {
      const updated = await prisma.worker.update({
        where: { id: workerId },
        data: { publicSlug: candidate },
        include: { _count: { select: { workLogs: true, invoices: true } } },
      });
      return NextResponse.json({ worker: toWorkerDto(updated) }, { status: 200 });
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === "P2002" && attempt < 4) continue;
      throw err;
    }
  }

  return NextResponse.json({ error: "Could not allocate unique public slug." }, { status: 500 });
}
