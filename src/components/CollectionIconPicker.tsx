import { useState } from "react";
import { LayoutGrid } from "lucide-react";
import { useT } from "../i18n";
import {
  COLLECTION_ICON_GROUPS,
  findCollectionIcon,
} from "../lib/collectionIcons";
import EmptyState from "./EmptyState";
import Modal from "./Modal";
import NavItem from "./NavItem";
import SearchInput from "./SearchInput";
import SelectButton from "./SelectButton";
import { SidebarNavigation } from "./Sidebar";
import { useElementSize } from "./useElementSize";

const allIcons = COLLECTION_ICON_GROUPS.flatMap(group => group.icons);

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
  const current = findCollectionIcon(value);
  const [measure, { width }] = useElementSize<HTMLDivElement>({ measureOnMount: true });
  // Leave room for at least five icon columns beside the translated category labels.
  const compact = width > 0 && width < (lang === "zh" ? 400 : 456);
  const [category, setCategory] = useState(() =>
    COLLECTION_ICON_GROUPS.find(group => group.icons.includes(current))?.id ?? "",
  );
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const active = term ? "" : category;
  const choose = (id: string) => {
    setCategory(id);
    setQuery("");
  };
  const options = COLLECTION_ICON_GROUPS.map(({ id, label, icons }) => {
    const Icon = icons[0].Icon;
    return { value: id, label: label[lang], icon: <Icon size={16} /> };
  });
  const icons = term
    ? allIcons.filter(({ id, label }) => label.zh.includes(term) || label.en.toLowerCase().includes(term) || id.includes(term))
    : COLLECTION_ICON_GROUPS.find(group => group.id === category)?.icons ?? allIcons;

  return (
    <div ref={measure} className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {compact && (
          <SelectButton variant="pill" keyboard className={lang === "zh" ? "w-32 shrink-0" : "w-48 shrink-0"}
            options={options} value={active} emptyLabel={t["collections.allIconCategories"]} onChange={choose} />
        )}
        <SearchInput
          type="search"
          wrapperClassName="min-w-0 flex-[1_1_13rem]"
          value={query}
          onChange={setQuery}
          placeholder={t["collections.searchIcons"]}
          aria-label={t["collections.searchIcons"]}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || event.key !== "Enter") return;
            event.preventDefault();
            if (term && icons.length === 1) onPick(icons[0].id);
          }}
        />
      </div>
      <div className="flex gap-4">
        {!compact && (
          <nav aria-label={t["collections.allIconCategories"]}
            className={`max-h-80 shrink-0 overflow-y-auto ${lang === "zh" ? "w-36" : "w-52"}`}>
            <SidebarNavigation className="grid">
              <NavItem active={!active} leading={<LayoutGrid size={16} />}
                label={t["collections.allIconCategories"]} onClick={() => choose("")} />
              {options.map(({ value, label, icon }) => (
                <NavItem key={value} active={active === value} leading={icon} label={label}
                  onClick={() => choose(value)} />
              ))}
            </SidebarNavigation>
          </nav>
        )}
        <div key={term ? `search:${term}` : category}
          className={`min-w-0 flex-1 overflow-y-auto overscroll-contain p-1 ${compact ? "h-[11.625rem]" : "[contain:size]"}`}>
          {icons.length === 0 ? <EmptyState size="card" text={t["global.empty"]} /> : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(40px,1fr))] gap-1.5">
              {icons.map((preset) => {
                const { id, Icon } = preset;
                const selected = current.id === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={selected}
                    aria-label={preset.label[lang]}
                    data-tooltip={preset.label[lang]}
                    data-state-layer={selected ? undefined : ""}
                    onClick={() => onPick(id)}
                    className={`flex h-10 w-full items-center justify-center rounded-control border transition-colors cursor-pointer ${
                      selected
                        ? "accent-ring border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--accent-text)]"
                        : "border-line text-secondary hover:text-primary"
                    }`}
                  >
                    <Icon size={18} />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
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
