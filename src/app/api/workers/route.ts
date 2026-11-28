import { NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/bootstrap";
import { getReadyPrisma } from "@/lib/db";
import { toWorkerDto } from "@/lib/dto";

export const dynamic = "force-dynamic";

export async function GET() {
  await ensureSeeded();
  const prisma = await getReadyPrisma();

  const workers = await prisma.worker.findMany({
    include: {
      _count: {
        select: {
          workLogs: true,
          invoices: true,
        },
      },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });

  const painterIndex = workers.findIndex((w) => w.id === "worker-painter");
  const sorted =
    painterIndex > 0
      ? [workers[painterIndex], ...workers.slice(0, painterIndex), ...workers.slice(painterIndex + 1)]
      : workers;

  return NextResponse.json({
    workers: sorted.map(toWorkerDto),
  });
}
