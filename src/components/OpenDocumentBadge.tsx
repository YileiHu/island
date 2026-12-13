import { useT } from "../i18n";
import { useWorkspace } from "../lib/workspace/WorkspaceProvider";
import Badge from "./Badge";

export default function OpenDocumentBadge({ id }: { id: string }) {
  const { t } = useT();
  const { openDocumentIds } = useWorkspace();
  if (!openDocumentIds.has(id)) return null;
  return <Badge variant="outline" className="shrink-0" style={{ backgroundColor: "rgb(var(--c-surface))" }}>{t["workspace.openDocument"]}</Badge>;
}
