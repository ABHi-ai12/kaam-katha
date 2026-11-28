import { NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/bootstrap";
import { storageProvider } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  await ensureSeeded();

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart/form-data upload." }, { status: 400 });
  }

  const candidate = formData.get("file") ?? Array.from(formData.values()).find((v) => v instanceof File);
  if (!(candidate instanceof File)) {
    return NextResponse.json({ error: "Image file is required." }, { status: 400 });
  }

  try {
    const buffer = Buffer.from(await candidate.arrayBuffer());
    const stored = await storageProvider.saveRasterImage(buffer);
    return NextResponse.json(stored, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Upload failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
