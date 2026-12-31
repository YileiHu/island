import type { LucideIcon } from "lucide-react";
import { useSlidingThumb } from "../lib/useSlidingThumb";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  title?: string;
  icon?: LucideIcon;
  /** Rendered but not clickable — used when a step needs a precondition. */
  disabled?: boolean;
}

interface Props<T extends string> {
  /** A collapsed panel can leave every option unpressed. */
  value: T | null;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  /** Visible and accessible name for the option group. */
  label?: string;
  className?: string;
  /** Stretch the control to the available width (options are equal by default). */
  stretch?: boolean;
}

function SegmentedTrack<T extends string>({
  value,
  options,
  onChange,
  className = "",
}: Omit<Props<T>, "label" | "stretch">) {
  const { trackRef, thumbRef } = useSlidingThumb(value);
  return (
    <div
      ref={trackRef}
      data-sliding-thumb-track=""
      className={`inline-grid grid-flow-col auto-cols-fr gap-x-0.5 p-[2px] ${className}`}
    >
      {/* Inset the slot 3px and the key 1px so it covers the slot even at the rounded ends. */}
      <span aria-hidden className="field-inset pointer-events-none absolute inset-[3px] -z-[2] rounded-pill border" />
      <span ref={thumbRef} data-sliding-thumb="" className="box-content -m-px rounded-pill p-px" aria-hidden hidden />
      {options.map(({ value: optionValue, label, title, icon: Icon, disabled = false }) => {
        const active = optionValue === value;
        return (
          <button
            key={optionValue}
            type="button"
            data-tooltip={title}
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onChange(optionValue)}
            className="segmented-option relative isolate flex h-[27px] min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-pill px-3.5 py-0 text-caption leading-none text-tertiary transition-colors duration-fast motion-reduce:transition-none cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
          >
            {Icon && <Icon size={12} />}
            {/* Reserve the active (bold + letter-spaced) width in every state,
                otherwise switching options changes the control's intrinsic
                width and nudges its neighbours. */}
            <span className="grid text-center">
              <span
                aria-hidden
                className="invisible col-start-1 row-start-1 font-semibold tracking-[0.01em]"
              >
                {label}
              </span>
              <span className="col-start-1 row-start-1">{label}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

export default function SegmentedToggle<T extends string>({ label, className = "", stretch = false, ...props }: Props<T>) {
  const width = stretch ? "w-full" : "";
  if (!label) return <SegmentedTrack {...props} className={`flex-shrink-0 ${width} ${className}`} />;
  return (
    <div role="group" aria-label={label} className={`inline-flex items-center gap-2 ${width} ${className}`}>
      <span
        aria-hidden
        className="shrink-0 whitespace-nowrap text-caption"
        style={{ color: "color-mix(in srgb, var(--accent-text) 45%, rgb(var(--c-muted)))" }}
      >
        {label}
      </span>
      <SegmentedTrack {...props} className={stretch ? "min-w-0 flex-1" : "flex-shrink-0"} />
    </div>
  );
}
