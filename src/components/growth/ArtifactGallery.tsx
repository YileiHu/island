import { useState } from "react";
import { DndContext, PointerSensor, useDraggable, useSensor, useSensors } from "@dnd-kit/core";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useT } from "../../i18n";
import { useDragClickGuard } from "../../lib/useDragClickGuard";
import Button from "../Button";
import ImageViewer, { type ViewerImage } from "../ImageViewer";
import ArtifactFrame from "./ArtifactFrame";
import DiamondRule from "../DiamondRule";
import { seasonTitleStyle } from "../../lib/displayTitle";

interface DeckProps {
  images: ViewerImage[];
  index: number;
  move: (step: number) => void;
  onZoom: () => void;
}

// Keep the controls stationary while the frames move underneath them.
function Deck({ images, index, move, onZoom }: DeckProps) {
  const { t } = useT();
  const count = images.length;
  const { setNodeRef, listeners, transform, isDragging } = useDraggable({
    id: "artifact-gallery", disabled: count < 2,
  });
  const guard = useDragClickGuard(isDragging);
  const drag = Math.max(-48, Math.min(48, transform?.x ?? 0));
  const depth = count >= 5 ? 2 : 1;
  // Each visible edge extends by the shift minus half the width lost to scaling.
  const reach = count === 1 ? 0 : depth === 2 ? 19 : 13;

  return (
    <div className="mx-auto" style={{ width: `${100 / (1 + 2 * reach / 100)}%`, maxWidth: "min(760px, 73vh)" }}>
      <div ref={setNodeRef} {...listeners} {...guard}
        onKeyDownCapture={guard.onPointerDownCapture}
        className="relative aspect-[16/10] touch-pan-y select-none">
        {images.map((image, i) => {
          let offset = i - index;
          if (offset > count / 2) offset -= count;
          if (offset < -count / 2) offset += count;
          const distance = Math.abs(offset);
          // Keep the next pair mounted behind the stack so it can fade into view.
          if (distance > depth + 1) return null;
          const layer = Math.min(distance, depth);
          const shift = Math.sign(offset) * (layer === 2 ? 32 : 20);
          const scale = [1, 0.86, 0.74][layer];
          return (
            <div key={i} aria-hidden
              className={`pointer-events-none absolute inset-0 ${isDragging ? "" : "motion-safe:transition-[transform,opacity] motion-safe:duration-slow motion-safe:ease-out"}`}
              style={{
                zIndex: 3 - distance,
                opacity: distance > depth ? 0 : [1, 0.4, 0.15][distance],
                transform: `translateX(calc(${shift}% + ${drag * scale * 0.45}px)) scale(${scale})`,
              }}>
              <ArtifactFrame>
                <img src={image.src} alt="" draggable={false} className="h-full w-full object-contain" />
              </ArtifactFrame>
            </div>
          );
        })}
        {[-1, 1].map(step => {
          if (count === 1 || (count === 2 && (index + step < 0 || index + step >= count))) return null;
          return (
            <Button key={step} variant="ghost" tabIndex={-1}
              aria-label={t[step < 0 ? "imageViewer.previous" : "imageViewer.next"]}
              className="!absolute top-[8%] z-10 h-[84%] !p-0 opacity-0"
              style={{ width: `${reach}%`, [step < 0 ? "right" : "left"]: "100%" }}
              onClick={() => move(step)} />
          );
        })}
        <Button variant="ghost" aria-label={`${t["growth.artifactViewImage"]} · ${images[index].alt}`}
          className="!absolute inset-0 z-10 cursor-zoom-in !border-0 !bg-transparent !p-0 before:hidden after:hidden focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          onClick={onZoom} />
      </div>
    </div>
  );
}

export default function ArtifactGallery({ images, initialIndex }: { images: ViewerImage[]; initialIndex: number }) {
  const { t } = useT();
  const [index, select] = useState(initialIndex);
  const [open, setOpen] = useState(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const count = images.length;
  const move = (step: number) => select(current => (current + step + count) % count);

  return (
    <>
      <section aria-label={t["growth.artifactImages"]}
        onKeyDown={event => {
          if (count < 2 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          event.stopPropagation();
          move(event.key === "ArrowLeft" ? -1 : 1);
        }}>
        <DndContext sensors={sensors} autoScroll={false}
          onDragEnd={({ delta }) => {
            if (Math.abs(delta.x) >= 24 && Math.abs(delta.x) > Math.abs(delta.y)) move(delta.x < 0 ? 1 : -1);
          }}>
          <Deck images={images} index={index} move={move} onZoom={() => setOpen(true)} />
        </DndContext>
        {count > 1 && (
          <div className="mx-auto mt-3 flex max-w-64 items-center justify-center gap-3 text-tertiary">
            <Button variant="ghost" size="icon-sm" aria-label={t["imageViewer.previous"]} onClick={() => move(-1)}>
              <ChevronLeft size={18} />
            </Button>
            <DiamondRule />
            <span aria-live="polite" aria-atomic="true" className="text-control font-semibold tabular-nums tracking-wide text-secondary" style={seasonTitleStyle}>
              {String(index + 1).padStart(2, "0")} / {String(count).padStart(2, "0")}
            </span>
            <DiamondRule mirror />
            <Button variant="ghost" size="icon-sm" aria-label={t["imageViewer.next"]} onClick={() => move(1)}>
              <ChevronRight size={18} />
            </Button>
          </div>
        )}
      </section>
      <ImageViewer open={open} images={images} index={index} onIndexChange={select}
        onClose={() => setOpen(false)} title={t["growth.artifactViewImage"]} />
    </>
  );
}
