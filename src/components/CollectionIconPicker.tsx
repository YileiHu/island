import { useT } from "../i18n";
import {
  COLLECTION_ICON_GROUPS,
  DEFAULT_COLLECTION_ICON,
} from "../lib/collectionIcons";
import Modal from "./Modal";

/**
 * Grouped grid of preset collection icons; picking one commits immediately.
 * Cells keep a comfortable minimum size whether shown in a modal or inline.
 */
export function CollectionIconGrid({
  value,
  onPick,
}: {
  value?: string;
  onPick: (icon: string) => void;
}) {
  const { lang, t } = useT();
  const current = value || DEFAULT_COLLECTION_ICON;

  return (
    <div className="space-y-4">
      {COLLECTION_ICON_GROUPS.map((group) => (
        <div key={group.id} className="space-y-1.5">
          <p className="text-caption text-muted">{group.label[lang]}</p>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(40px,1fr))] gap-2">
            {group.icons.map((preset) => {
              const { id, Icon } = preset;
              const active = current === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  aria-label={preset.label[lang]}
                  data-tooltip={preset.label[lang]}
                  data-state-layer={active ? undefined : ""}
                  onClick={() => onPick(id)}
                  className={`flex aspect-square w-full items-center justify-center rounded-control border transition-colors cursor-pointer ${
                    active
                      ? "accent-ring border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--accent-text)]"
                      : "border-line text-secondary hover:text-primary"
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
  );
}

/** Modal wrapper around CollectionIconGrid for context-menu icon changes. */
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
  const { t } = useT();
  return (
    <Modal open={open} onClose={onClose} title={t["collections.chooseIcon"]} size="lg">
      <CollectionIconGrid value={value} onPick={onPick} />
    </Modal>
  );
}
