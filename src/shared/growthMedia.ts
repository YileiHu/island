import type { GrowthImageBatch } from "./models";

/** The cover counts as one of the ordered work images. */
export const MAX_ARTIFACT_IMAGES = 30;
export const MAX_ARTIFACT_IMAGE_MB = 60;
export const MAX_ARTIFACT_IMAGE_BYTES = MAX_ARTIFACT_IMAGE_MB * 1024 * 1024;

/** Decode one image at a time, preserving input order and counting only successes toward the cap. */
export async function collectArtifactImages<T>(
  sources: T[],
  limit: number,
  current: () => boolean,
  store: (source: T) => Promise<string | undefined>,
): Promise<GrowthImageBatch> {
  const batch: GrowthImageBatch = { files: [], failed: 0, skipped: 0 };
  for (const [index, source] of sources.entries()) {
    if (!current()) break;
    if (batch.files.length >= limit) {
      batch.skipped = sources.length - index;
      break;
    }
    try {
      const name = await store(source);
      if (name) batch.files.push(name);
      else batch.failed++;
    } catch {
      batch.failed++;
    }
  }
  return batch;
}
