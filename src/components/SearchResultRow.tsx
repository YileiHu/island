import type { ComponentProps, DragEventHandler } from "react";
import type { LucideIcon } from "lucide-react";
import ItemRow from "./ItemRow";
import SearchHighlight from "./SearchHighlight";

interface Props {
  id: string;
  icon: LucideIcon;
  title: string;
  detail: string;
  terms: string[];
  active: boolean;
  onSelect: () => void;
  label?: string;
  menuItems?: ComponentProps<typeof ItemRow>["menuItems"];
  onDragStart?: DragEventHandler<HTMLDivElement>;
}

export default function SearchResultRow({ id, icon: Icon, title, detail, terms, active, onSelect, label, menuItems, onDragStart }: Props) {
  return (
    <ItemRow id={id} className="duration-press" menuItems={menuItems} draggable={!!onDragStart} onDragStart={onDragStart} role="option" tabIndex={-1}
      tooltip={detail || title} aria-selected={active} active={active} onPrimaryClick={onSelect}
      leading={<Icon size={16} strokeWidth={1.75} className={`shrink-0 ${active ? "text-[var(--accent-text)]" : "text-tertiary"}`} />}
      title={<>
        <span className="block truncate"><SearchHighlight text={title} terms={terms} /></span>
        {detail && <span className="mt-0.5 block truncate text-caption text-tertiary">
          <SearchHighlight text={detail.slice(0, 300)} terms={terms} />
        </span>}
      </>}
      trailing={label && <span className="text-caption text-muted">{label}</span>}
    />
  );
}
