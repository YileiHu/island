/** A fading rule with a diamond at the end nearest the heading. */
export default function ChronicleRule({ mirror = false }: { mirror?: boolean }) {
  return (
    <span aria-hidden className={`flex min-w-0 flex-1 items-center ${mirror ? "-scale-x-100" : ""}`}>
      <span className="h-px flex-1 bg-gradient-to-r from-transparent to-current opacity-30" />
      <span className="size-1.5 shrink-0 rotate-45 bg-current opacity-60" />
    </span>
  );
}
