import { useSplitMenu } from "../../lib/workspace/useSplitMenu";
import { makeGrowthTab } from "../../lib/workspace/types";
import { ExternalLink, ImageIcon, Pencil, Trash2 } from "lucide-react";
import Badge from "../Badge";
import type { MenuItem } from "../ContextMenu";
import { useContextMenu } from "../../lib/useContextMenu";
import { useT } from "../../i18n";
import { growthCoverUrl, plainTextExcerpt } from "../../lib/growth";
import { localDateFromStamp } from "../../lib/dates";
import type { GrowthArtifact } from "../../shared/models";
import { ARTIFACT_KIND_KEYS } from "./labels";

interface Props {
  artifact: GrowthArtifact;
  onOpen: (artifact: GrowthArtifact) => void;
  onEdit: (artifact: GrowthArtifact) => void;
  onDelete: (artifact: GrowthArtifact) => void;
}

/** One card on the season wall: cover, title, blurb, metadata. */
export default function GrowthArtifactCard({ artifact, onOpen, onEdit, onDelete }: Props) {
  const { t } = useT();
  const splitMenu = useSplitMenu();
  const { onContextMenu } = useContextMenu();
  const cover = artifact.cover ? growthCoverUrl(artifact.cover) : null;
  const blurb = artifact.note.trim() || plainTextExcerpt(artifact.body, 110);
  const date = artifact.createdOn ?? localDateFromStamp(artifact.createdAt);
  const menuItems: MenuItem[] = [
    ...splitMenu(makeGrowthTab("artifact", artifact.id, artifact.createdAt, artifact.title)),
    {
      label: t["growth.editArtifact"],
      icon: <Pencil size={14} />,
      onClick: () => onEdit(artifact),
    },
  ];
  if (artifact.url) {
    menuItems.push({
      label: t["growth.artifactOpenLink"],
      icon: <ExternalLink size={14} />,
      onClick: () => void window.desktop.openUrl(artifact.url),
    });
  }
  menuItems.push({
    label: t["menu.delete"],
    icon: <Trash2 size={14} />,
    danger: true,
    onClick: () => onDelete(artifact),
  });

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={artifact.title}
      onClick={() => onOpen(artifact)}
      onContextMenu={(event) => onContextMenu(event, menuItems)}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onOpen(artifact);
      }}
      className="group flex h-full cursor-pointer flex-col rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/60 focus-visible:ring-offset-4 focus-visible:ring-offset-base"
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="card-interactive relative aspect-[16/10] w-full overflow-hidden rounded-card bg-elevated">
          {cover ? (
            <img
              src={cover}
              loading="lazy"
              alt=""
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 bg-[var(--accent-muted)] text-[var(--accent-text)]">
              <ImageIcon size={28} strokeWidth={1.4} />
              <span className="text-control">{t[ARTIFACT_KIND_KEYS[artifact.kind]]}</span>
            </div>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 px-1 pt-3">
          <span className="line-clamp-2 text-section font-semibold leading-snug text-primary group-hover:text-[var(--accent-text)]">
            {artifact.title}
          </span>
          {blurb ? (
            <span className="line-clamp-2 text-control leading-relaxed text-tertiary">{blurb}</span>
          ) : (
            <Badge variant="outline" className="w-fit text-warning">
              {t["growth.artifactNeedsContent"]}
            </Badge>
          )}
          <span className="mt-auto flex min-w-0 items-center gap-1.5 pt-1.5 text-caption text-tertiary">
            {cover && <Badge variant="outline">{t[ARTIFACT_KIND_KEYS[artifact.kind]]}</Badge>}
            {artifact.capabilityName && (
              <span className="min-w-0 truncate">{artifact.capabilityName}</span>
            )}
            <span className="ml-auto flex-shrink-0 tabular-nums">{date}</span>
          </span>
        </div>
      </div>
    </div>
  );
}
