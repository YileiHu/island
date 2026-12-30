import { ImageOff, Music, Play } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEventHandler } from "react";
import { createPortal } from "react-dom";
import { useT } from "../i18n";
import { formatMediaTime, thumbnail, useMediaAccess } from "../lib/mediaAccess";
import { useContextMenu } from "../lib/useContextMenu";
import type { MediaSummary } from "../shared/models";
import AudioCover from "./AudioCover";
import type { MenuItem } from "./ContextMenu";
import FloatingTooltip from "./FloatingTooltip";
import { RECEIVER_TILE_FOCUS } from "./SearchReceiver";

interface Props {
  items: MediaSummary[];
  columns: number;
  lines: number;
  prefix: string;
  activeId?: string;
  onSelect: (index: number) => void;
  menu: (index: number) => MenuItem[] | undefined;
  drag: (index: number) => DragEventHandler<HTMLDivElement> | undefined;
}

export default function MediaPickerGrid({ items, columns, lines, prefix, activeId, ...actions }: Props) {
  return <div className="grid h-full gap-1 p-1" style={{
    gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
    gridTemplateRows: `repeat(${lines}, minmax(0, 1fr))`,
  }}>
    {items.map((item, index) => (
      <MediaTile key={item.ref.galleryId + "/" + item.ref.assetId} item={item} index={index}
        id={prefix + index} active={activeId === prefix + index} {...actions} />
    ))}
  </div>;
}

type TileProps = Pick<Props, "onSelect" | "menu" | "drag"> & {
  item: MediaSummary;
  index: number;
  id: string;
  active: boolean;
};

function MediaTile({ item, index, id, active, onSelect, menu, drag }: TileProps) {
  const { t } = useT();
  const { onContextMenu } = useContextMenu();
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const root = useMemo(() => host?.closest<HTMLElement>('[role="listbox"]') ?? undefined, [host]);
  const media = useMediaAccess(item.ref, host, root);
  const [hover, setHover] = useState(false);
  const [anchor, setAnchor] = useState<DOMRect>();
  const [failed, setFailed] = useState<string>();
  const onDragStart = drag(index);
  const audio = item.kind === "audio";
  const Icon = audio ? Music : item.kind === "video" ? Play : ImageOff;
  const time = item.duration ? formatMediaTime(item.duration / 1000) : undefined;
  const detail = [t[`gallery.${item.kind}`], time, item.captured?.slice(0, 10)].filter(Boolean).join(" · ");
  function dismiss() {
    setHover(false);
    setAnchor(undefined);
  }
  useEffect(() => {
    if (!hover || !host) return;
    const timer = window.setTimeout(() => setAnchor(host.getBoundingClientRect()), 400);
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    window.addEventListener("blur", dismiss);
    window.addEventListener("keydown", dismiss, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("blur", dismiss);
      window.removeEventListener("keydown", dismiss, true);
    };
  }, [hover, host]);

  const fallback = <div className={`flex h-full flex-col items-center justify-center gap-1 px-2 text-muted ${item.kind !== "image" ? "pb-5" : ""}`}>
    {item.kind === "image" && <Icon size={16} />}
    <span className="w-full truncate text-center text-caption">{item.title}</span>
  </div>;
  const asset = item.ref.assetId;
  const src = media ? thumbnail(media.token, asset, 256) : undefined;
  return <div ref={setHost} id={id} role="option" aria-selected={active} aria-label={item.title + " · " + detail}
    className={`image-tile relative min-h-0 min-w-0 !aspect-auto cursor-pointer overflow-hidden select-none hover:!border-strong ${
      active ? RECEIVER_TILE_FOCUS : ""}`}
    draggable={!!onDragStart} onDragStart={event => { dismiss(); onDragStart?.(event); }}
    onMouseEnter={event => { if (!event.buttons) setHover(true); }} onMouseLeave={dismiss} onMouseDown={dismiss}
    onContextMenu={event => {
      const entries = menu(index);
      if (entries) onContextMenu(event, entries);
    }}
    onClick={() => onSelect(index)}>
    <div className="absolute inset-0">
      {media === undefined ? null : !media || failed === src ? fallback : audio ?
        <AudioCover view={media.token} id={asset} size={256} className="h-full w-full object-cover" fallback={fallback} /> :
        <img alt="" draggable={false} decoding="async" className="h-full w-full object-cover"
          src={src} onError={() => setFailed(src)} />}
      {item.kind !== "image" && <span className="absolute bottom-0.5 right-0.5 flex max-w-full items-center gap-0.5 rounded-pill bg-surface/90 px-1 text-meta tabular-nums text-primary">
        <Icon size={10} /><span className="truncate">{time}</span>
      </span>}
    </div>
    {hover && anchor && <MediaHint anchor={anchor} title={item.title} detail={detail}
      src={media && failed !== src ? thumbnail(media.token, asset, 512) : undefined} />}
  </div>;
}

function MediaHint({ anchor, title, detail, src }: {
  anchor: DOMRect; title: string; detail: string; src?: string;
}) {
  const [failed, setFailed] = useState<string>();
  const right = window.innerWidth - anchor.right;
  const leftSide = anchor.left > right;
  const width = Math.min(346, Math.max(anchor.left, right) - 16);
  const left = leftSide ? anchor.left - width - 8 : anchor.right + 8;
  const panel = useRef<HTMLDivElement>(null);
  const showImage = src && failed !== src;
  useLayoutEffect(() => {
    const box = panel.current;
    if (!box) return;
    const height = box.offsetHeight;
    const centered = anchor.top + (anchor.height - height) / 2;
    box.style.top = Math.max(8, Math.min(window.innerHeight - height - 8, centered)) + "px";
  }, [anchor, showImage, title, detail]);
  return createPortal(
    <FloatingTooltip ref={panel} className="fixed flex flex-col overflow-hidden text-primary"
      style={{ zIndex: 100, width, left, maxHeight: "calc(100vh - 16px)", whiteSpace: "normal" }}>
      {showImage && <img alt="" src={src} className="mb-1 h-60 min-h-0 w-full object-contain" onError={() => setFailed(src)} />}
      <div className="break-all font-medium">{title}</div>
      <div className="text-muted">{detail}</div>
    </FloatingTooltip>, document.body,
  );
}
