import { FileWarning, FileImage, Lock, Unplug, Info, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useT } from "../i18n";
import { issueKind, issueTone } from "../lib/dataIssues";
import type { DataIssueReason } from "../shared/models";
import Modal from "./Modal";
import Button from "./Button";

function issueIcon(reason: DataIssueReason) {
  switch (issueKind(reason)) {
    case "locked": return Lock;
    case "offline": return Unplug;
    case "unreferenced": return FileImage;
    case "incomplete": return Info;
    default: return FileWarning;
  }
}

export default function DataIssueIndicator({ reason, iconOnly, size = 16 }: {
  reason: DataIssueReason; iconOnly?: boolean; size?: number;
}) {
  const { t } = useT();
  const label = t[`issue.${reason}`];
  const Icon = issueIcon(reason);
  return <span data-tooltip={label} className={`inline-flex min-w-0 max-w-full items-center gap-1 text-caption ${issueTone(reason)}`}>
    <Icon size={size} className="shrink-0" aria-hidden />
    <span className={iconOnly ? "sr-only" : "truncate"}>{label}</span>
  </span>;
}

export function DataIssueDetails({ reason, title, icon, onClose, recheck, busy, actions, children }: {
  reason: DataIssueReason; title?: string; icon?: LucideIcon;
  onClose: () => void; recheck?: () => void; busy?: boolean;
  actions?: ReactNode; children: ReactNode;
}) {
  const { t } = useT();
  return <Modal open size="md" icon={icon ?? issueIcon(reason)} title={title ?? t[`issue.${reason}`]} onClose={onClose}
    footer={recheck || actions ? <>
      {recheck && <Button variant={actions ? "secondary" : "primary"} size="sm" disabled={busy}
        className={actions ? "mr-auto" : undefined} onClick={recheck}>{t["maintenance.recheck"]}</Button>}
      {actions}
    </> : undefined}>
    <div className="flex flex-col gap-4">{children}</div>
  </Modal>;
}
