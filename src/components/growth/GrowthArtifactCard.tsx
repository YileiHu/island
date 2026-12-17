import { useSplitMenu } from "../../lib/workspace/useSplitMenu";
import { makeGrowthTab } from "../../lib/workspace/types";
import { AppWindow, FileText, Package, Pencil, Play, Shapes, Trash2 } from "lucide-react";
import ArtifactFrame from "./ArtifactFrame";
import { CapabilityLaurels } from "./CapabilityHeading";
import { seasonTitleStyle } from "../../lib/displayTitle";
import type { MenuItem } from "../ContextMenu";
import { useContextMenu } from "../../lib/useContextMenu";
import { useT } from "../../i18n";
import { growthCoverUrl, plainTextExcerpt } from "../../lib/growth";
import { localDateFromStamp } from "../../lib/dates";
import type { GrowthArtifact } from "../../shared/models";
import { ARTIFACT_KIND_KEYS } from "./labels";

const kindIcons = { demo: Play, doc: FileText, software: AppWindow, release: Package, other: Shapes };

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
  const KindIcon = kindIcons[artifact.kind];
  const kind = t[ARTIFACT_KIND_KEYS[artifact.kind]];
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
      className="group flex h-full min-w-0 cursor-pointer flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/60 focus-visible:ring-offset-4 focus-visible:ring-offset-base"
    >
      <div className="card-interactive">
        <ArtifactFrame>
          {cover ? (
            <img
              src={cover}
              loading="lazy"
              alt=""
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 bg-[radial-gradient(closest-side,var(--accent-muted),transparent)] text-secondary">
              <CapabilityLaurels>
                <span className="px-1 text-[var(--accent-text)]"><KindIcon size={26} strokeWidth={1.4} /></span>
              </CapabilityLaurels>
              <span className="text-control font-semibold tracking-wide" style={seasonTitleStyle}>{kind}</span>
            </div>
          )}
        </ArtifactFrame>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 px-1 pt-3 text-center">
        <span style={seasonTitleStyle} className="line-clamp-2 break-words text-section font-semibold leading-snug text-primary group-hover:text-[var(--accent-text)]">
          {artifact.title}
        </span>
        {blurb ? (
          <span className="line-clamp-2 break-words text-control leading-relaxed text-tertiary">{blurb}</span>
        ) : (
          <span className="text-caption text-muted">{t["growth.artifactNeedsContent"]}</span>
        )}
        <span className="mt-auto flex flex-wrap items-baseline justify-center gap-x-2 gap-y-1 pt-1 text-caption text-tertiary">
          {cover && <span>{kind}</span>}
          {artifact.capabilityName && <span className="max-w-full truncate">{artifact.capabilityName}</span>}
          <time className="tabular-nums" style={seasonTitleStyle}>{date}</time>
        </span>
      </div>
    </div>
  );
}
