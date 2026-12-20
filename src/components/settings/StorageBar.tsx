export function percentWidth(size: number, total: number) {
  return (total ? size / total * 100 : 0) + "%";
}

export function StorageBar({ bytes, total, color = "var(--accent)" }: { bytes: number; total: number; color?: string }) {
  return (
    <span aria-hidden className="relative mx-1 block h-3 min-w-0 flex-1" style={{ color }}>
      <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-strong/60" />
      {bytes > 0 && total > 0 && (
        <span className="absolute left-0 top-1/2 h-[3px] -translate-y-1/2"
          style={{
            width: percentWidth(bytes, total),
            background: "linear-gradient(to right, color-mix(in srgb, currentColor 55%, transparent), currentColor)",
          }}>
          <span className="absolute right-0 top-1/2 size-1.5 -translate-y-1/2 translate-x-1/2 rotate-45 bg-current" />
        </span>
      )}
    </span>
  );
}
