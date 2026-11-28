import { NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/bootstrap";
import { getReadyPrisma } from "@/lib/db";
import { toPublicPassportDto } from "@/lib/dto";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  await ensureSeeded();
  const prisma = await getReadyPrisma();
  const { slug } = await context.params;

  const worker = await prisma.worker.findUnique({
    where: { publicSlug: slug },
    select: {
      id: true,
      fullName: true,
      primaryTrade: true,
      city: true,
      publicSlug: true,
      publicEnabled: true,
    },
  });

  if (!worker || !worker.publicEnabled) {
    return NextResponse.json(
      { error: "Work Passport not found or public sharing is disabled." },
      { status: 404 },
    );
  }

  const logs = await prisma.workLog.findMany({
    where: { workerId: worker.id },
    include: {
      employer: true,
      attachments: true,
    },
    orderBy: [{ workDate: "desc" }, { recordedAt: "desc" }, { id: "desc" }],
  });

  return NextResponse.json(toPublicPassportDto(worker, logs), { status: 200 });
}
