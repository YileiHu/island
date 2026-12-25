import { useT } from "../i18n";
import { issueDisplayReason, issueTone } from "../lib/dataIssues";
import type { DataIssueReason } from "../shared/models";
import DataIssueIndicator from "./DataIssueIndicator";

interface Props {
  reason: DataIssueReason;
  iconSize?: number;
  showLabel?: boolean;
}

/** Shared contents for issue thumbnails and file cards across the four libraries. */
export default function IssueFilePlaceholder({ reason, iconSize = 24, showLabel = true }: Props) {
  const { t } = useT();
  const displayReason = issueDisplayReason(reason);
  return (
    <div className={`flex h-full w-full flex-col items-center justify-center gap-2 ${showLabel ? "px-3 text-center" : ""}`}>
      <DataIssueIndicator reason={reason} iconOnly size={iconSize} />
      {showLabel && (
        <span className={`line-clamp-2 break-words text-caption ${issueTone(reason)}`}>
          {t[`issue.${displayReason}`]}
        </span>
      )}
    </div>
  );
}
