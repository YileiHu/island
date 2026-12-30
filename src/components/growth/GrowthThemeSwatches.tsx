import { useT } from "../../i18n";
import { TAG_COLORS, type TagColorKey } from "../../lib/colors";

interface Props {
  value: TagColorKey;
  onChange: (key: TagColorKey) => void;
  /** 24px in the season and domain forms; 20px for a compact strip. */
  size?: "sm" | "md";
}

/** One palette swatch row shared by the season and domain forms. */
export default function GrowthThemeSwatches({ value, onChange, size = "md" }: Props) {
  const { t } = useT();
  return (
    // The selected swatch draws a 2px ring with a 2px offset (4px outside its
    // box) and hover scales it; without padding the modal body's scrollport
    // clips the leftmost swatch.
    <div className="flex flex-wrap gap-2 p-1.5">
      {TAG_COLORS.map((color) => {
        const active = color.key === value;
        return (
          <button
            key={color.key}
            type="button"
            aria-pressed={active}
            aria-label={t[`tagColor.${color.key}`]}
            data-tooltip={t[`tagColor.${color.key}`]}
            onClick={() => onChange(color.key)}
            className={`${size === "md" ? "h-6 w-6" : "h-5 w-5"} flex-shrink-0 rounded-full transition-transform focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
              active
                ? "ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-surface"
                : "ring-1 ring-strong/40 motion-safe:hover:scale-110"
            }`}
            style={{ backgroundColor: color.bar }}
          />
        );
      })}
    </div>
  );
}
