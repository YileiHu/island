import { ChevronsDownUp, ChevronsUpDown, ListPlus } from "lucide-react";
import { useT } from "../../i18n";
import Button from "../Button";
import { ToolbarGroup } from "../ToolbarControls";

export default function LibraryGroupActions({ expanded, onAdd, onToggle }: {
  expanded: boolean;
  onAdd: () => void;
  onToggle: () => void;
}) {
  const { t } = useT();
  return (
    <ToolbarGroup>
      <Button variant="ghost" size="icon-sm" onClick={onAdd} title={t["collections.addGroup"]}>
        <ListPlus size={16} />
      </Button>
      <Button variant="ghost" size="icon-sm" onClick={onToggle}
        title={t[expanded ? "collections.collapseAll" : "collections.expandAll"]}>
        {expanded ? <ChevronsDownUp size={16} /> : <ChevronsUpDown size={16} />}
      </Button>
    </ToolbarGroup>
  );
}
