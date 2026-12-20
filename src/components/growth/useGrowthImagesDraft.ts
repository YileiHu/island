import { useCallback, useEffect, useRef, useState } from "react";
import { moveItem } from "../../lib/collectionOps";

/** Gallery cap shared by the editor and the server-side normalizer. */
export const MAX_ARTIFACT_IMAGES = 6;

/**
 * Owns the artifact gallery lifecycle: files picked in this session are
 * removed on cancel. Managed roots retain previously saved files for review.
 */
export default function useGrowthImagesDraft({
  open,
  initialImages,
  pickTitle,
}: {
  open: boolean;
  initialImages: string[];
  pickTitle: string;
}) {
  const [images, setImages] = useState<string[]>([]);
  const pickedRef = useRef<Set<string>>(new Set());
  const key = initialImages.join("|");

  useEffect(() => {
    if (!open) return;
    const next = [...initialImages];
    setImages(next);
    pickedRef.current = new Set();
    // `key` captures the initial list without depending on array identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, key]);

  // Unmount cleanup for drafts (module switch / split close); a saved gallery
  // clears `pickedRef` in `commitAfterSave` so live files are never touched.
  useEffect(
    () => () => {
      for (const name of pickedRef.current) {
        void window.desktop.deleteGrowthCover(name).catch(() => undefined);
      }
      pickedRef.current = new Set();
    },
    [],
  );

  const add = useCallback(async (): Promise<string | null> => {
    if (images.length >= MAX_ARTIFACT_IMAGES) return null;
    const session = pickedRef.current;
    const name = await window.desktop.pickGrowthCover(pickTitle);
    if (!name) return null;
    // A native picker may finish after cancel, save or unmount.
    if (session !== pickedRef.current) {
      void window.desktop.deleteGrowthCover(name).catch(() => undefined);
      return null;
    }
    session.add(name);
    setImages((previous) => (previous.length >= MAX_ARTIFACT_IMAGES ? previous : [...previous, name]));
    return name;
  }, [images.length, pickTitle]);

  const remove = useCallback((name: string) => {
    setImages((previous) => previous.filter((item) => item !== name));
  }, []);

  // Same array move as the other ordering surfaces; `moveItem` returns the
  // original array for no-ops, so a stale drag never re-renders the gallery.
  const reorder = useCallback((from: number, to: number) => {
    setImages((previous) => moveItem(previous, from, to));
  }, []);

  const commitAfterSave = useCallback((saved: string[]) => {
    const keep = new Set(saved);
    const drop = new Set(
      [...pickedRef.current].filter((name) => name && !keep.has(name)),
    );
    for (const name of drop) {
      void window.desktop.deleteGrowthCover(name).catch(() => undefined);
    }
    pickedRef.current = new Set();
  }, []);

  const discardOnCancel = useCallback(() => {
    for (const name of pickedRef.current) {
      void window.desktop.deleteGrowthCover(name).catch(() => undefined);
    }
    pickedRef.current = new Set();
  }, []);

  return {
    images,
    add,
    remove,
    reorder,
    commitAfterSave,
    discardOnCancel,
    max: MAX_ARTIFACT_IMAGES,
  };
}
