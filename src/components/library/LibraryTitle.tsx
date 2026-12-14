import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import { CollectionIcon } from "../../lib/collectionIcons";
import Breadcrumbs, { type Breadcrumb } from "../Breadcrumbs";
import Button from "../Button";

interface Props {
  title: string;
  /** Preset id of the selected collection; rendered as its icon. */
  icon?: string | null;
  count?: ReactNode;
  parent?: Breadcrumb;
}

export default function LibraryTitle({ title, icon, count, parent }: Props) {
  return (
    <>
      <Breadcrumbs
        current={title}
        parents={parent ? [parent] : []}
        leading={icon != null && (
          <span className="shrink-0 text-tertiary">
            <CollectionIcon icon={icon} size={16} />
          </span>
        )}
      />
      {count !== undefined && <span className="shrink-0 text-caption text-tertiary tabular-nums">{count}</span>}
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
