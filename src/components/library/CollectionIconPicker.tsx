import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useT } from "../../i18n";
import {
  COLLECTION_ICON_GROUPS,
  DEFAULT_COLLECTION_ICON,
  type CollectionIconPreset,
} from "../../lib/collectionIcons";
import FloatingTooltip from "../FloatingTooltip";
import Modal from "../Modal";

interface TipState {
  label: string;
  x: number;
  y: number;
  above: boolean;
}

/**
 * Grouped grid of preset collection icons; picking one commits immediately.
 * Every cell fills its track, so the column and row gaps are the same value.
 */
export default function CollectionIconPicker({
  open,
  value,
  onPick,
  onClose,
}: {
  open: boolean;
  value?: string;
  onPick: (icon: string) => void;
  onClose: () => void;
}) {
  const { lang, t } = useT();
  const [tip, setTip] = useState<TipState | null>(null);
  const current = value || DEFAULT_COLLECTION_ICON;

  // The hint is viewport-anchored, so a scroll or resize invalidates it.
  useEffect(() => {
    if (!tip) return;
    const hide = () => setTip(null);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [tip]);

  useEffect(() => {
    if (!open) setTip(null);
  }, [open]);

  const openTip = useCallback(
    (target: HTMLElement, preset: CollectionIconPreset) => {
      const rect = target.getBoundingClientRect();
      // Names are short; clamping by a half width keeps edge cells inside the window.
      const half = 64;
      const x = Math.min(Math.max(rect.left + rect.width / 2, half), window.innerWidth - half);
      const above = rect.top >= 56;
      setTip({
        label: preset.label[lang],
        x,
        y: above ? rect.top - 6 : rect.bottom + 6,
        above,
      });
    },
    [lang],
  );

  const closeTip = () => setTip(null);

  return (
    <Modal open={open} onClose={onClose} title={t["collections.chooseIcon"]} size="lg">
      <div className="space-y-4">
        {COLLECTION_ICON_GROUPS.map((group) => (
          <div key={group.id} className="space-y-1.5">
            <p className="text-caption text-muted">{group.label[lang]}</p>
            <div className="grid grid-cols-12 gap-2">
              {group.icons.map((preset) => {
                const { id, Icon } = preset;
                const active = current === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    aria-label={preset.label[lang]}
                    onClick={() => onPick(id)}
                    onMouseEnter={(event) => openTip(event.currentTarget, preset)}
                    onFocus={(event) => openTip(event.currentTarget, preset)}
                    onMouseLeave={closeTip}
                    onBlur={closeTip}
                    className={`flex aspect-square w-full items-center justify-center rounded-control border transition-colors cursor-pointer ${
                      active
                        ? "accent-ring border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--accent-text)]"
                        : "border-line text-secondary hover:bg-elevated/60 hover:text-primary"
                    }`}
                  >
                    <Icon size={18} />
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {/* Portalled: the panel's pop animation makes it a containing block for
          `fixed`, which would drag the hint out of place and clip it. */}
      {tip && createPortal(
        <FloatingTooltip
          className="fixed"
          style={{
            left: tip.x,
            top: tip.y,
            transform: tip.above ? "translate(-50%, -100%)" : "translate(-50%, 0)",
            zIndex: 70,
          }}
        >
          {tip.label}
        </FloatingTooltip>,
        document.body,
      )}
    </Modal>
  );
}
