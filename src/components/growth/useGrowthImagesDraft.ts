import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "../../i18n";
import { imageExtension, isImageInput } from "../../lib/assetUrl";
import { moveItem } from "../../lib/collectionOps";
import { useToast } from "../../lib/toast";
import {
  collectArtifactImages, MAX_ARTIFACT_IMAGES, MAX_ARTIFACT_IMAGE_BYTES, MAX_ARTIFACT_IMAGE_MB,
} from "../../shared/growthMedia";

function discard(files: Iterable<string>) {
  for (const name of files) void window.desktop.deleteGrowthCover(name).catch(() => undefined);
}

function importFiles(files: File[], limit: number, current: () => boolean) {
  return collectArtifactImages(files, limit, current, async file => {
    const ext = imageExtension(file);
    if (!isImageInput(file) || !ext || !file.size || file.size > MAX_ARTIFACT_IMAGE_BYTES) return;
    const bytes = await file.arrayBuffer();
    if (!current()) return;
    const result = await window.desktop.pickGrowthImages({ ext, bytes });
    return result.files[0];
  });
}

interface Session {
  picked: Set<string>;
  pending: boolean;
}

/** A session owns only newly imported drafts, never the work's original images. */
export default function useGrowthImagesDraft(open: boolean, initialImages: string[], initialCover: string) {
  const { t } = useT();
  const toast = useToast();
  const [images, setImages] = useState<string[]>([]);
  const [cover, setCover] = useState("");
  const [importing, setImporting] = useState(false);
  const sessionRef = useRef<Session | null>(null);
  const key = initialImages.join("|");

  const finish = useCallback((saved: string[] = []) => {
    const session = sessionRef.current;
    if (!session) return;
    sessionRef.current = null;
    for (const name of saved) session.picked.delete(name);
    discard(session.picked);
  }, []);

  useEffect(() => {
    if (!open) return;
    sessionRef.current = { picked: new Set(), pending: false };
    setImages(initialImages);
    setCover(initialCover || initialImages[0] || "");
    setImporting(false);
    return () => finish();
    // The list can be reconstructed on each render. Only its contents matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, key, initialCover, finish]);

  const add = async (files?: File[]) => {
    const session = sessionRef.current;
    if (!session || session.pending) return;
    const remaining = MAX_ARTIFACT_IMAGES - images.length;
    if (remaining <= 0) return toast(t["growth.artifactImagesFull"], "info");
    const current = () => sessionRef.current === session;
    session.pending = true;
    setImporting(true);
    try {
      const batch = files
        ? await importFiles(files, remaining, current)
        : await window.desktop.pickGrowthImages({ title: t["growth.artifactCoverDialogTitle"], limit: remaining });
      if (!current()) return discard(batch.files);
      if (batch.files.length) {
        for (const name of batch.files) session.picked.add(name);
        setImages(previous => [...previous, ...batch.files]);
        setCover(previous => previous || batch.files[0]);
      }
      const messages = [];
      if (batch.failed) messages.push(t["growth.artifactImagesFailed"]
        .replace("{count}", String(batch.failed)).replace("{size}", String(MAX_ARTIFACT_IMAGE_MB)));
      if (batch.skipped) messages.push(t["growth.artifactImagesSkipped"].replace("{count}", String(batch.skipped)));
      if (messages.length) toast(messages.join(" "), batch.failed ? "error" : "info");
    } catch {
      if (current()) toast(t["growth.artifactPickerFailed"], "error");
    } finally {
      session.pending = false;
      if (current()) setImporting(false);
    }
  };

  const remove = (name: string) => {
    const next = images.filter(item => item !== name);
    setImages(next);
    if (name === cover) setCover(next[0] ?? "");
  };

  const reorder = (from: number, to: number) => setImages(previous => moveItem(previous, from, to));

  return { images, cover, setCover, importing, add, remove, reorder, finish };
}
