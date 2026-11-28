import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const SAFE_FILENAME_RE = /^[a-zA-Z0-9._-]+$/;

type SupportedImageFormat = {
  ext: "png" | "jpg" | "webp" | "gif";
  mime: string;
};

export interface StoredFileResult {
  filename: string;
  fileUrl: string;
  mimeType: string;
  sizeBytes: number;
}

export interface StorageProvider {
  saveRasterImage(buffer: Buffer, originalName?: string): Promise<StoredFileResult>;
  readFile(filename: string): Promise<{ buffer: Buffer; mimeType: string } | null>;
}

function detectRasterImage(buffer: Buffer): SupportedImageFormat | null {
  if (buffer.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return { ext: "png", mime: "image/png" };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }

  // GIF: GIF87a or GIF89a
  if (
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38
  ) {
    return { ext: "gif", mime: "image/gif" };
  }

  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: "webp", mime: "image/webp" };
  }

  return null;
}

function mimeFromExtension(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  return "application/octet-stream";
}

export function getStorageDir(): string {
  return process.env.STORAGE_DIR || path.join(process.cwd(), "data", "uploads");
}

export class LocalStorageProvider implements StorageProvider {
  async ensureDir(): Promise<string> {
    const dir = getStorageDir();
    await fs.mkdir(dir, { recursive: true });
    return dir;
  }

  async saveRasterImage(buffer: Buffer): Promise<StoredFileResult> {
    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
      throw new Error("Image size must be between 1 byte and 5 MB.");
    }
    const detected = detectRasterImage(buffer);
    if (!detected) {
      throw new Error("Only PNG, JPEG, WEBP, or GIF images are supported.");
    }

    const dir = await this.ensureDir();
    const filename = `${crypto.randomUUID()}.${detected.ext}`;
    await fs.writeFile(path.join(dir, filename), buffer);

    return {
      filename,
      fileUrl: `/api/uploads/${filename}`,
      mimeType: detected.mime,
      sizeBytes: buffer.length,
    };
  }

  async writeNamedImageIfMissing(filename: string, buffer: Buffer): Promise<string> {
    if (!SAFE_FILENAME_RE.test(filename) || filename.includes("..")) {
      throw new Error("Invalid filename.");
    }
    const dir = await this.ensureDir();
    const target = path.join(dir, filename);
    try {
      await fs.access(target);
    } catch {
      await fs.writeFile(target, buffer);
    }
    return `/api/uploads/${filename}`;
  }

  async readFile(filename: string): Promise<{ buffer: Buffer; mimeType: string } | null> {
    const base = path.basename(filename);
    if (base !== filename || !SAFE_FILENAME_RE.test(base) || base.includes("..")) {
      return null;
    }
    const dir = getStorageDir();
    const fullPath = path.join(dir, base);
    try {
      const buffer = await fs.readFile(fullPath);
      return {
        buffer,
        mimeType: mimeFromExtension(base),
      };
    } catch {
      return null;
    }
  }
}

export const storageProvider = new LocalStorageProvider();
