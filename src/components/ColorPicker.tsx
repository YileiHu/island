import { Palette } from "lucide-react";
import { useT } from "../i18n";
import type { Translation } from "../i18n/zh";
import { TAG_COLORS, findTagColor } from "../lib/colors";
import type { MenuItem } from "./ContextMenu";

interface ColorSelection {
  clearable?: boolean;
}

function colorOptions(t: Translation, value?: string | null, clearable = false) {
  const current = findTagColor(value);
  return TAG_COLORS.map((color) => ({
    ...color,
    label: t[`tagColor.${color.key}`],
    selected: current === color,
    next: clearable && current === color ? "" : color.bar,
  }));
}

interface ColorMenuItemOptions extends ColorSelection {
  label: string;
  current?: string | null;
  onSelect: (color: string) => void;
}

export function buildColorMenuItem(t: Translation, options: ColorMenuItemOptions): MenuItem {
  const { label, current, clearable, onSelect } = options;
  return {
    label,
    icon: <Palette size={14} />,
    children: colorOptions(t, current, clearable).map((color) => ({
      label: color.label,
      icon: <span className="block w-3 h-3 rounded-full" style={{ backgroundColor: color.bar }} />,
      checked: color.selected,
      onClick: () => onSelect(color.next),
    })),
  };
}

interface ColorSwatchPickerProps extends ColorSelection {
  value: string;
  onChange: (color: string) => void;
}

export function ColorSwatchPicker({ value, clearable, onChange }: ColorSwatchPickerProps) {
  const { t } = useT();
  return (
    <div className="flex flex-wrap items-center gap-2 mt-2 p-1">
      {colorOptions(t, value, clearable).map((color) => (
        <button
          key={color.key}
          type="button"
          aria-label={color.label}
          aria-pressed={color.selected}
          data-tooltip={color.label}
          onClick={() => onChange(color.next)}
          className="w-6 h-6 rounded-full transition-transform motion-safe:hover:scale-110"
          style={{
            backgroundColor: color.bar,
            boxShadow: color.selected
              ? "0 0 0 2px var(--accent)"
              : "inset 0 0 0 1px var(--ring-subtle)",
          }}
        />
      ))}
    </div>
  );
}
