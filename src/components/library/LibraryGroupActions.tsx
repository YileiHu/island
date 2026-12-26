import { ChevronsDownUp, ChevronsUpDown, ListPlus } from "lucide-react";
import { useT } from "../../i18n";
import Button from "../Button";
import { ToolbarGroup } from "../ToolbarControls";

export default function LibraryGroupActions({ expanded, onAdd, onToggle, addLabel, disabled }: {
  expanded: boolean;
  onAdd: () => void;
  onToggle?: () => void;
  addLabel?: string;
  disabled?: boolean;
}) {
  const { t } = useT();
  return (
    <ToolbarGroup>
      <Button variant="ghost" size="icon-sm" onClick={onAdd} disabled={disabled} title={addLabel ?? t["collections.addGroup"]}>
        <ListPlus size={16} />
      </Button>
      {onToggle && <Button variant="ghost" size="icon-sm" onClick={onToggle} disabled={disabled}
        title={t[expanded ? "collections.collapseAll" : "collections.expandAll"]}>
        {expanded ? <ChevronsDownUp size={16} /> : <ChevronsUpDown size={16} />}
      </Button>}
    </ToolbarGroup>
  );
}
