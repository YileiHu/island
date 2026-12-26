import { CircleAlert, FileClock, FileImage, FileQuestion, FileX, Lock, ShieldAlert, Unplug, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useT } from "../i18n";
import { issueDisplayReason, issueKind, issueTone } from "../lib/dataIssues";
import type { DataIssueReason } from "../shared/models";
import { PropertyShell, propertyIcon, type PropertyKind } from "./ObjectInfoDialog";
import Button from "./Button";
import Spinner from "./Spinner";

function issueIcon(reason: DataIssueReason) {
  switch (issueKind(reason)) {
    case "locked": return Lock;
    case "offline": return Unplug;
    case "unreferenced": return FileImage;
    case "incomplete": case "unmatched": return FileClock;
    case "missing": return FileQuestion;
    case "changed": return FileClock;
    case "invalid": case "unsupported": return FileX;
    case "unreadable": case "brokenRef": return FileQuestion;
    case "unsafe": return ShieldAlert;
    case "conflict": case "space": case "database": return CircleAlert;
    default: return FileQuestion;
  }
}

export default function DataIssueIndicator({ reason, iconOnly, size = 16 }: {
  reason: DataIssueReason; iconOnly?: boolean; size?: number;
}) {
  const { t } = useT();
  const displayReason = issueDisplayReason(reason);
  const label = t[`issue.${displayReason}`];
  const rawLabel = t[`issue.${reason}`];
  const Icon = issueIcon(reason);
  return <span data-tooltip={rawLabel === label ? label : `${label}\n${rawLabel}`}
    className={`inline-flex min-w-0 max-w-full items-center justify-center gap-1 text-caption ${issueTone(reason)}`}>
    <Icon size={size} className="shrink-0" aria-hidden />
    <span className={iconOnly ? "sr-only" : "truncate"}>{label}</span>
  </span>;
}

/** Small status mark that flags a missing or broken catalog entry in mixed lists. */
export function IssueDot({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`size-1.5 shrink-0 rounded-full bg-danger ${className}`} />;
}

/** Lightweight task-oriented block: main reason, secondary reasons and one-line advice. */
export function IssueHint({ reason, extraReasons, hint, children, specific }: {
  reason: DataIssueReason; extraReasons?: DataIssueReason[]; hint: string; children?: ReactNode; specific?: string;
}) {
  const { t } = useT();
  const Icon = issueIcon(reason);
  const extras = (extraReasons ?? []).filter(r => r !== reason);
  return <div className="flex flex-col gap-2 rounded-control border border-line/60 bg-elevated/40 p-3">
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="inline-flex min-w-0 items-center gap-2 text-body font-medium text-primary">
        <Icon size={16} aria-hidden className={`shrink-0 ${issueTone(reason)}`} />
        {specific ?? t[`issue.${issueDisplayReason(reason)}`]}
      </span>
      {extras.map(r => <DataIssueIndicator key={r} reason={r} />)}
    </span>
    <p className="text-control leading-relaxed text-secondary">{hint}</p>
    {children}
  </div>;
}

export function DataIssueDetails({ reason, title, icon, kind, subject, owner, recheckLabel, auxiliary, onClose, recheck, busy, checking = busy, actions, children }: {
  reason: DataIssueReason; title?: string; icon?: LucideIcon;
  kind?: PropertyKind; subject?: string; owner?: ReactNode; auxiliary?: ReactNode; recheckLabel?: string;
  onClose: () => void; recheck?: () => void; busy?: boolean; checking?: boolean;
  actions?: ReactNode; children: ReactNode;
}) {
  const { t } = useT();
  return <PropertyShell icon={kind ? propertyIcon(kind) : icon ?? issueIcon(reason)}
    title={kind ? t[`properties.${kind}`] : title ?? t[`issue.${issueDisplayReason(reason)}`]} close={onClose}
    footer={recheck || actions ? <>
      {auxiliary && <div className="mr-auto">{auxiliary}</div>}
      {recheck && <Button variant={actions ? "secondary" : "primary"} size="sm" disabled={busy}
        className={actions ? "mr-auto" : undefined} onClick={recheck}>{checking && <Spinner />}{recheckLabel ?? t["maintenance.recheck"]}</Button>}
      {actions}
    </> : undefined}>
    <div className="flex flex-col gap-4">
      {subject && <div className="space-y-2">
        <div className="select-text text-section font-semibold text-primary [overflow-wrap:anywhere]">{subject}</div>
        {owner && <div className="flex flex-wrap items-center gap-2 text-control text-tertiary">{owner}</div>}
      </div>}
      {children}
    </div>
  </PropertyShell>;
}
