export function PathValue({ value }: { value: string }) {
  const split = Math.max(value.lastIndexOf("/"), value.lastIndexOf("\\")) + 1;
  const dir = value.slice(0, split);
  const leaf = value.slice(split);
  return <span className="flex select-text" data-tooltip={value}>
    {dir && <span className="truncate">{dir}</span>}
    <span className={`truncate ${dir ? "max-w-[65%] shrink-0" : ""}`}>{leaf}</span>
  </span>;
}

/** Quiet, selectable mono path text that keeps the leaf folder visible on narrow widths. */
export function LocationPath({ value, className = "" }: { value: string; className?: string }) {
  return (
    <span className={`block min-w-0 font-mono text-caption text-muted ${className}`}>
      <PathValue value={value} />
    </span>
  );
}
