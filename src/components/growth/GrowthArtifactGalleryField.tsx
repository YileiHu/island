import { useEffect, useRef, useState } from "react";
import { rectSortingStrategy } from "@dnd-kit/sortable";
import { ImageIcon, ImagePlus, ImageMinus } from "lucide-react";
import Button from "../Button";
import DashedCard from "../DashedCard";
import SectionCard from "../SectionCard";
import { DROP_TARGET_CLASSES, SELECTED_COVER_CLASSES } from "../SelectionCheck";
import SortableList from "../SortableList";
import Spinner from "../Spinner";
import type { MenuItem } from "../ContextMenu";
import { useT } from "../../i18n";
import { fileDrop } from "../../lib/fileDrop";
import { growthCoverUrl } from "../../lib/growth";
import { navigateGrid } from "../../lib/navigateGrid";
import { useContextMenu } from "../../lib/useContextMenu";
import { MAX_ARTIFACT_IMAGES, MAX_ARTIFACT_IMAGE_MB } from "../../shared/growthMedia";
import GrowthSectionHeading from "./GrowthSectionHeading";

interface Props {
  images: string[];
  cover: string;
  importing: boolean;
  onAdd: (files?: File[]) => void;
  onRemove: (name: string) => void;
  onSetCover: (name: string) => void;
  onReorder: (from: number, to: number) => void;
  onPreview: (index: number) => void;
}

export default function GrowthArtifactGalleryField({
  images, cover, importing, onAdd, onRemove, onSetCover, onReorder, onPreview,
}: Props) {
  const { t } = useT();
  const { onContextMenu } = useContextMenu();
  const [dragOver, setDragOver] = useState(false);
  const [focused, setFocused] = useState("");
  const tabStop = images.includes(focused) ? focused : images[0];
  const section = useRef<HTMLElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const beforeAdd = useRef(0);
  const full = images.length >= MAX_ARTIFACT_IMAGES;
  const pick = () => onAdd();

  useEffect(() => {
    if (importing) {
      beforeAdd.current = images.length;
      // The add button becomes disabled and the tiles become inert. Keep paste
      // events inside this dialog without disturbing focus in the text fields.
      if (document.activeElement === document.body || section.current?.contains(document.activeElement)) {
        section.current?.focus({ preventScroll: true });
      }
      return;
    }
    const body = scroller.current;
    if (body && beforeAdd.current && images.length > beforeAdd.current) body.scrollTop = body.scrollHeight;
    beforeAdd.current = 0;
  }, [images.length, importing]);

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
    <section ref={section} tabIndex={-1} aria-label={t["growth.artifactImages"]} aria-busy={importing}
      {...fileDrop(importing || full, onAdd, setDragOver)}>
      <GrowthSectionHeading
        title={t["growth.artifactImages"]}
        count={<span aria-live="polite">{images.length} / {MAX_ARTIFACT_IMAGES}</span>}
        add={{ label: t["growth.artifactAddImage"], onClick: pick, disabled: importing || full }}
      >
        {importing && (
          <span role="status" className="flex items-center gap-2 text-caption text-muted">
            <Spinner />{t["growth.artifactImagesImporting"]}
          </span>
        )}
      </GrowthSectionHeading>
      <div inert={importing} className={dragOver ? `rounded-control ${DROP_TARGET_CLASSES}` : undefined}>
        {images.length === 0 ? (
          <DashedCard
            shape="card"
            onClick={pick}
            className="flex w-full flex-col items-center gap-1 py-5 text-secondary"
          >
            <ImagePlus size={22} className="mb-1 text-muted" />
            <span className="text-body font-medium">{t["growth.artifactImagesDrop"]}</span>
            <span className="text-caption text-muted">
              {t["growth.artifactImagesHint"].replace("{size}", String(MAX_ARTIFACT_IMAGE_MB))}
            </span>
          </DashedCard>
        ) : (
          <SectionCard
            title=""
            showHeader={false}
            bodyRef={scroller}
            bodyClassName="max-h-48 overflow-y-auto p-2"
          >
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,104px),1fr))] gap-2" onKeyDown={navigateGrid}>
              <SortableList
                sortingStrategy={rectSortingStrategy}
                className="contents"
                items={images}
                itemId={name => name}
                onReorder={onReorder}
                overlayShape="card"
                interactiveChildren
                renderItem={(name, index) => (
                  <Button
                    type="button"
                    variant="plain"
                    size="xs"
                    tabIndex={name === tabStop ? 0 : -1}
                    onFocus={() => setFocused(name)}
                    className={`relative w-full cursor-grab !p-0 align-top active:cursor-grabbing ${cover === name ? SELECTED_COVER_CLASSES : ""}`}
                    onContextMenu={event => {
                      const tile = event.currentTarget;
                      onContextMenu(event, imageMenu(name), {
                        keyboard: event.button === 0,
                        onClose: () => requestAnimationFrame(() => {
                          if (document.activeElement !== document.body) return;
                          const target = tile.isConnected ? tile : section.current;
                          target?.focus({ preventScroll: true });
                        }),
                      });
                    }}
                    onClick={() => onPreview(index)}
                    aria-label={`${t["growth.artifactViewImage"]} ${index + 1}${cover === name ? " · " + t["growth.artifactCover"] : ""}`}
                    title={t["growth.artifactViewImage"]}
                  >
                    <img src={growthCoverUrl(name)} alt="" draggable={false} loading="lazy" decoding="async"
                      className="image-tile w-full" />
                    <span className="absolute bottom-1 left-1 rounded-chip bg-surface/90 px-1.5 py-0.5 text-caption tabular-nums text-primary">
                      {index + 1}{cover === name && ` · ${t["growth.artifactCover"]}`}
                    </span>
                  </Button>
                )}
                renderOverlay={name => (
                  <img src={growthCoverUrl(name)} alt="" draggable={false} className="image-tile w-full" />
                )}
              />
              {!full && (
                <DashedCard onClick={pick}
                  className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-1 text-caption text-muted">
                  <ImagePlus size={18} />{t["growth.artifactAddImage"]}
                </DashedCard>
              )}
            </div>
          </SectionCard>
        )}
      </div>
      {!!images.length && (
        <p className="mt-2 text-caption text-muted">
          {full ? t["growth.artifactImagesFull"] : t["growth.artifactImagesAppend"]}
          {" · "}{t["growth.artifactImagesActions"]}
        </p>
      )}
    </section>
  );
}
