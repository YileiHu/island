import { useState, type ReactNode } from "react";
import { thumbnail } from "../lib/mediaAccess";

export default function AudioCover({ view, id, className, fallback, loading, size }: {
  view: string;
  id: string;
  className: string;
  fallback: ReactNode;
  loading?: "lazy" | "eager";
  size?: number;
}) {
  const src = thumbnail(view, id, size);
  const [failed, setFailed] = useState<string>();
  if (failed === src) return fallback;
  return <img key={src} src={src} alt="" draggable={false} decoding="async" loading={loading}
    className={className} onError={() => setFailed(src)} />;
}
