import { useId, useRef, useState, type RefObject } from "react";
import { Shapes } from "lucide-react";
import { useT } from "../i18n";
import { COLLECTION_ICON_GROUPS, findCollectionIcon } from "../lib/collectionIcons";
import { useSearchNavigation } from "../lib/useSearchNavigation";
import Modal from "./Modal";
import SearchInput from "./SearchInput";
import SearchReceiver, { RECEIVER_TILE_FOCUS, RECEIVER_WIDTH, ReceiverEmpty, ReceiverKeys } from "./SearchReceiver";
import { useElementSize } from "./useElementSize";

const allIcons = COLLECTION_ICON_GROUPS.flatMap(group => group.icons);
const categories = COLLECTION_ICON_GROUPS.map(group => group.id);
const cellWidth = 40;
const gap = 6;

export function CollectionIconGrid({ value, onPick, input }: {
  value?: string;
  onPick: (icon: string) => void;
  input?: RefObject<HTMLInputElement | null>;
}) {
  const { lang, t } = useT();
  const current = findCollectionIcon(value);
  const listId = useId();
  const prefix = listId + "-icon-";
  const [measure, { width }] = useElementSize<HTMLDivElement>({ measureOnMount: true });
  const columns = Math.max(1, Math.floor((width + gap) / (cellWidth + gap)));
  const [category, setCategory] = useState(() =>
    COLLECTION_ICON_GROUPS.find(group => group.icons.includes(current))?.id ?? "",
  );
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const active = term ? "" : category;
  const options = COLLECTION_ICON_GROUPS.map(({ id, label, icons }) => {
    const Icon = icons[0].Icon;
    return { value: id, label: label[lang], icon: <Icon size={16} /> };
  });
  const icons = term
    ? allIcons.filter(({ id, label }) => label.zh.includes(term) || label.en.toLowerCase().includes(term) || id.includes(term))
    : COLLECTION_ICON_GROUPS.find(group => group.id === category)?.icons ?? allIcons;

  // An icon change commits immediately. Require an explicit choice unless the search is unambiguous.
  const { activeId, index, onKeyDown, reset } = useSearchNavigation(
    icons.map(icon => ({ key: icon.id })), prefix, categories, active || null, choose, row => onPick(row.key),
    { columns, autoSelectFirst: !!term && icons.length === 1 },
  );
  function choose(id: string | null) {
    setCategory(id ?? "");
    setQuery("");
    reset();
    input?.current?.focus();
  }

  const searchInput = (
    <SearchInput ref={input} type="search" value={query} placeholder={t["collections.searchIcons"]}
      aria-label={t["collections.searchIcons"]} role="combobox" aria-expanded={true} aria-controls={listId}
      aria-activedescendant={activeId} onPointerDown={reset} onKeyDown={onKeyDown}
      onChange={text => { setQuery(text); reset(); }} />
  );
  return (
    <SearchReceiver input={searchInput} allLabel={t["collections.allIconCategories"]} options={options}
      value={active} onChange={choose} state={icons.length ? "ready" : "idle"}
      count={icons.length} position={activeId ? index + 1 : undefined}>
      <div key={term ? `search:${term}` : category} id={listId} role="listbox" aria-label={t["collections.chooseIcon"]}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-p-1 p-1">
        {icons.length === 0 ? <ReceiverEmpty text={t["global.empty"]} /> : (
          <div ref={measure} className="grid" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap }}>
            {icons.map(({ id, label, Icon }, index) => {
              const optionId = prefix + index;
              const selected = current.id === id;
              return (
                <button
                  key={id}
                  type="button"
                  id={optionId}
                  role="option"
                  tabIndex={-1}
                  aria-selected={selected}
                  aria-label={label[lang]}
                  data-tooltip={label[lang]}
                  data-state-layer={selected ? undefined : ""}
                  onClick={() => onPick(id)}
                  className={`flex h-10 w-full items-center justify-center rounded-control border transition-colors cursor-pointer ${
                    activeId === optionId ? RECEIVER_TILE_FOCUS : ""
                  } ${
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
    </SearchReceiver>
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
  const input = useRef<HTMLInputElement>(null);
  return (
    <Modal open={open} onClose={onClose} title={t["collections.chooseIcon"]} icon={Shapes} size="lg"
      width={RECEIVER_WIDTH} initialFocusRef={input} footer={<ReceiverKeys confirmLabel={t["menu.changeIcon"]} />}>
      <CollectionIconGrid value={value} onPick={onPick} input={input} />
    </Modal>
  );
}
