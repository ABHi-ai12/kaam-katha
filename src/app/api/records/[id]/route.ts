import { NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/bootstrap";
import { getReadyPrisma } from "@/lib/db";
import { toWorkLogDto } from "@/lib/dto";
import { updateRecordSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  await ensureSeeded();
  const prisma = await getReadyPrisma();
  const { id } = await context.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = updateRecordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed." },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const existing = await prisma.workLog.findUnique({
    where: { id },
    include: {
      employer: true,
      attachments: true,
      invoice: { select: { id: true, invoiceNumber: true, status: true } },
    },
  });

  if (!existing) {
    return NextResponse.json({ error: "Work record not found." }, { status: 404 });
  }

  const touchesLockedField =
    data.wageAgreed !== undefined ||
    data.amountReceived !== undefined ||
    data.advanceAmount !== undefined ||
    data.materialCost !== undefined ||
    data.deductMaterial !== undefined ||
    data.employerName !== undefined;

  if (existing.invoiceId !== null && touchesLockedField) {
    return NextResponse.json(
      { error: "Yeh kaam pehle se kisi bill mein hai; iski raqam ya client edit nahi ki ja sakti." },
      { status: 409 },
    );
  }

  const nextWage = data.wageAgreed ?? existing.wageAgreed;
  const nextReceived = data.amountReceived ?? existing.amountReceived;
  const nextAdvance = data.advanceAmount ?? existing.advanceAmount;

  if (nextReceived + nextAdvance > nextWage) {
    return NextResponse.json(
      { error: "Amount received plus advance cannot exceed agreed wage." },
      { status: 400 },
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    let nextEmployerId = existing.employerId;

    if (data.employerName !== undefined) {
      const cleaned = data.employerName?.trim() || "";
      if (!cleaned) {
        nextEmployerId = null;
      } else {
        const employers = await tx.employer.findMany({
          where: { workerId: existing.workerId },
        });
        const match = employers.find(
          (emp) => emp.name.trim().toLowerCase() === cleaned.toLowerCase(),
        );
        if (match) {
          nextEmployerId = match.id;
        } else {
          const created = await tx.employer.create({
            data: {
              workerId: existing.workerId,
              name: cleaned,
              defaultSite: data.location?.trim() || existing.location || null,
            },
          });
          nextEmployerId = created.id;
        }
      }
    }

    const normalizedSkills =
      data.skills !== undefined
        ? JSON.stringify(Array.from(new Set(data.skills.map((s) => s.trim()).filter(Boolean))))
        : undefined;

    return tx.workLog.update({
      where: { id: existing.id },
      data: {
        ...(data.workDate !== undefined ? { workDate: data.workDate } : {}),
        ...(data.employerName !== undefined ? { employerId: nextEmployerId } : {}),
        ...(data.taskSummary !== undefined ? { taskSummary: data.taskSummary.trim() } : {}),
        ...(normalizedSkills !== undefined ? { skillsJson: normalizedSkills } : {}),
        ...(data.hoursWorked !== undefined ? { hoursWorked: data.hoursWorked } : {}),
        ...(data.location !== undefined ? { location: data.location?.trim() || null } : {}),
        ...(data.wageAgreed !== undefined ? { wageAgreed: data.wageAgreed } : {}),
        ...(data.amountReceived !== undefined ? { amountReceived: data.amountReceived } : {}),
        ...(data.advanceAmount !== undefined ? { advanceAmount: data.advanceAmount } : {}),
        ...(data.materialCost !== undefined ? { materialCost: data.materialCost } : {}),
        ...(data.materialsNote !== undefined
          ? { materialsNote: data.materialsNote?.trim() || null }
          : {}),
        ...(data.deductMaterial !== undefined ? { deductMaterial: data.deductMaterial } : {}),
      },
      include: {
        employer: true,
        attachments: true,
        invoice: { select: { id: true, invoiceNumber: true, status: true } },
      },
    });
  });

  return NextResponse.json({ record: toWorkLogDto(updated) }, { status: 200 });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  await ensureSeeded();
  const prisma = await getReadyPrisma();
  const { id } = await context.params;

  const existing = await prisma.workLog.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Work record not found." }, { status: 404 });
  }

  if (existing.invoiceId !== null) {
    return NextResponse.json(
      { error: "Bill mein shamil kaam delete nahi kiya ja sakta." },
      { status: 409 },
    );
  }

  await prisma.workLog.delete({ where: { id } });
  return NextResponse.json({ deleted: true, id }, { status: 200 });
}
