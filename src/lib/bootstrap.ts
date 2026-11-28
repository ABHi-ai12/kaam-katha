import { seedIfEmpty } from "../../prisma/seed";
import { getReadyPrisma } from "./db";

const globalBootstrap = globalThis as unknown as {
  kaamkathaSeedPromises?: Map<string, Promise<void>>;
};

const seedPromises = (globalBootstrap.kaamkathaSeedPromises ??= new Map());

export async function ensureSeeded(): Promise<void> {
  const key = process.env.DATABASE_URL || "default";
  let pending = seedPromises.get(key);
  if (!pending) {
    pending = (async () => {
      const prisma = await getReadyPrisma();
      await seedIfEmpty(prisma);
    })().catch((err) => {
      seedPromises.delete(key);
      throw err;
    });
    seedPromises.set(key, pending);
  }
  await pending;
}
