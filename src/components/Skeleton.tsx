export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={`motion-safe:animate-pulse rounded-chip bg-elevated/70 ${className ?? ""}`} />;
}

export function SkeletonRows({ count = 4, className = "" }: { count?: number; className?: string }) {
  return (
    <div className={`motion-fade ${className}`} aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-3 py-3">
          <Skeleton className="w-3 h-3 rounded-full" />
          <Skeleton className={i % 3 === 0 ? "h-3 w-2/5" : i % 3 === 1 ? "h-3 w-1/4" : "h-3 w-1/3"} />
          <Skeleton className="ml-auto h-2.5 w-16 max-w-[20%]" />
        </div>
      ))}
    </div>
  );
}
