import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import { CollectionIcon } from "../../lib/collectionIcons";
import Button from "../Button";

interface Props {
  title: ReactNode;
  /** Preset id of the selected collection; rendered as its icon. */
  icon?: string | null;
  count?: ReactNode;
  action?: ReactNode;
}

// Shared toolbar title: optional collection icon, title, optional count and a
// trailing inline action (for example the resource "clear tag" link).
export default function LibraryTitle({ title, icon, count, action }: Props) {
  return (
    <>
      {icon !== undefined && icon !== null && (
        <span className="flex-shrink-0 text-tertiary">
          <CollectionIcon icon={icon} size={16} />
        </span>
      )}
      <h1 className="min-w-0 truncate" title={typeof title === "string" ? title : undefined}>{title}</h1>
      {count !== undefined && <span className="shrink-0 text-caption text-tertiary tabular-nums">{count}</span>}
      {action}
    </>
  );
}

export function LibraryCreateButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button variant="primary" size="xs" onClick={onClick} title={label}>
      <Plus size={16} />
      {label}
    </Button>
  );
}
