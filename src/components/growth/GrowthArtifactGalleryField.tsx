import { ImageIcon, ImagePlus, ImageMinus } from "lucide-react";
import Button from "../Button";
import SectionCard from "../SectionCard";
import SortableList from "../SortableList";
import type { MenuItem } from "../ContextMenu";
import { useT } from "../../i18n";
import { growthCoverUrl } from "../../lib/growth";
import { useContextMenu } from "../../lib/useContextMenu";

interface Props {
  images: string[];
  cover: string;
  max: number;
  onAdd: () => void;
  onRemove: (name: string) => void;
  onSetCover: (name: string) => void;
  onReorder: (from: number, to: number) => void;
  /** Opens the shared viewer on the clicked thumbnail. */
  onPreview?: (index: number) => void;
}

/** Horizontal gallery editor: pick, drag to reorder, remove, choose the cover. */
export default function GrowthArtifactGalleryField({
  images,
  cover,
  max,
  onAdd,
  onRemove,
  onSetCover,
  onReorder,
  onPreview,
}: Props) {
  const { t } = useT();
  const { onContextMenu } = useContextMenu();
  const imageMenu = (name: string): MenuItem[] => {
    const items: MenuItem[] = [];
    if (cover !== name) {
      items.push({
        label: t["growth.artifactSetCover"],
        icon: <ImageIcon size={14} />,
        onClick: () => onSetCover(name),
      });
    }
    items.push({
      label: t["growth.artifactRemoveImage"],
      icon: <ImageMinus size={14} />,
      danger: true,
      onClick: () => onRemove(name),
    });
    return items;
  };
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <span className="block text-caption text-muted">{t["growth.artifactImages"]}</span>
        <span className="text-caption tabular-nums text-faint">
          {images.length} / {max}
        </span>
      </div>
      <SectionCard
        title=""
        showHeader={false}
        className="w-full min-w-0"
        bodyClassName="flex min-w-0 gap-3 overflow-x-auto p-2"
      >
        {images.length > 0 && (
          <SortableList
            direction="horizontal"
            className="gap-3"
            items={images}
            itemId={(name) => name}
            onReorder={onReorder}
            overlayShape="card"
            renderItem={(name, index) => (
              <div
                className="relative w-40 cursor-grab active:cursor-grabbing"
                onContextMenu={(event) => onContextMenu(event, imageMenu(name))}
                // The sortable row already owns the drag gesture; `SortableList`
                // swallows the click that ends a drag, so a plain click here
                // only means "preview".
                onClick={onPreview ? () => onPreview(index) : undefined}
                data-tooltip={onPreview ? t["growth.artifactViewImage"] : undefined}
              >
                <img
                  src={growthCoverUrl(name)}
                  alt=""
                  draggable={false}
                  className="image-tile w-full"
                />
                {cover === name && (
                  <span className="absolute bottom-1 left-1 rounded-chip bg-surface/90 px-1.5 py-0.5 text-caption tabular-nums text-primary">
                    {t["growth.artifactCover"]}
                  </span>
                )}
              </div>
            )}
            renderOverlay={(name) => (
              <img
                src={growthCoverUrl(name)}
                alt=""
                draggable={false}
                className="aspect-[16/10] w-40 object-cover"
              />
            )}
          />
        )}
        {images.length < max && (
          <Button
            variant="secondary"
            className="flex h-[100px] w-40 flex-shrink-0 flex-col gap-1"
            onClick={onAdd}
          >
            <ImagePlus size={18} />
            <span className="text-caption">{t["growth.artifactAddImage"]}</span>
          </Button>
        )}
      </SectionCard>
    </div>
  );
}
