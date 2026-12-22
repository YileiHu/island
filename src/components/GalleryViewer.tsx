import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useT } from "../i18n";
import { useObjectActions } from "../lib/useObjectActions";
import { useToast } from "../lib/toast";
import { mediaOriginal, useMediaAccess } from "../lib/mediaAccess";
import type { MediaRef, GalleryTile } from "../shared/models";
import MediaViewerStage from "./MediaViewerStage";
import TideLoader from "./TideLoader";
import MediaPlayer from "./MediaPlayer";
import ImageViewer from "./ImageViewer";
import type { MenuItem } from "./ContextMenu";
import { useMediaFullscreen } from "../lib/useMediaViewer";
import Modal from "./Modal";

export interface ViewerProps {
  item: Pick<GalleryTile, "id" | "title" | "kind">; index: number; total: number; session: string; view: string;
  jump: (index: number) => void; close: () => void;
}

export function MediaObjectViewer({ target, close }: { target: { items: MediaRef[]; index: number }; close: () => void }) {
  const [position, setPosition] = useState(target);
  const index = position.items === target.items ? position.index : target.index;
  const total = target.items.length;
  const jump = (next: number) => setPosition({ items: target.items, index: (next + total) % total });
  const ref = target.items[index];
  const item = useMediaAccess(ref);
  const actions = useObjectActions();
  const { t } = useT();
  const toast = useToast();
  useLayoutEffect(() => {
    if (item === null && total === 1) { close(); toast(t["gallery.referenceMissing"], "error"); }
  }, [item, t, toast, close, total]);
  const findNext = async (from: number, signal: AbortSignal) => {
    for (let i = from + 1; i < total && !signal.aborted; i++) {
      const preview = await window.desktop.acquireMedia(target.items[i], true);
      if (!preview) continue;
      await window.desktop.releaseMedia(preview.token);
      if (preview.kind !== "image") return i;
    }
  };
  return <GalleryViewer index={index} total={total} jump={jump} close={close} findNext={findNext}
    menuItems={item ? actions.menuSections({ ref }, undefined, undefined, close).links : undefined}
    media={item && { session: item.session, view: item.token,
      item: { id: ref.assetId, title: item.title, kind: item.kind } }} />;
}

type Media = Pick<ViewerProps, "session" | "view" | "item">;
type GalleryProps = Omit<ViewerProps, keyof Media> & {
  menuItems?: MenuItem[];
  media: Media | null | undefined;
  findNext: (from: number, signal: AbortSignal) => Promise<number | undefined>;
};

function source(media: Media) {
  return mediaOriginal(media.view, media.item.id);
}

// Keep the modal and fullscreen target mounted even while a reference grant
// is pending. Only the last painted stage and the requested stage can coexist.
export function GalleryViewer({ media, menuItems, index, total, jump: navigate, close, findNext }: GalleryProps) {
  const { t } = useT();
  const toast = useToast();
  const [repeatOne, setRepeatOne] = useState(false);
  const [autoIndex, setAutoIndex] = useState<number>();
  const pending = useRef<AbortController | null>(null);
  const preferences = useRef({ volume: 1, muted: false, rate: 1 });
  const jump = (position: number) => {
    pending.current?.abort();
    setAutoIndex(undefined);
    navigate(position);
  };
  const advance = async () => {
    pending.current?.abort();
    const controller = pending.current = new AbortController();
    try {
      const next = await findNext(index, controller.signal);
      if (controller.signal.aborted || next === undefined || next <= index || next >= total) return;
      setAutoIndex(next);
      navigate(next);
    } catch {
      if (!controller.signal.aborted) toast(t["gallery.operationFailed"], "error");
    }
  };
  const screen = useMediaFullscreen();
  const { frame, fullscreen, toggleFullscreen } = screen;
  const [hidden, setHidden] = useState(false);
  const [painted, setPainted] = useState<{ media: Media; index: number }>();
  const src = media && source(media);
  useLayoutEffect(() => () => pending.current?.abort(), [src, repeatOne]);
  const previous = painted && source(painted.media) !== src && media !== null ? painted : undefined;
  const switching = !!previous;
  const ready = useCallback(() => {
    if (media) setPainted(last => last && source(last.media) === source(media) ? last : { media, index });
  }, [media, index]);

  // A stalled original must not leave invisible controls above the old frame.
  useLayoutEffect(() => {
    if (!previous || !media) return;
    const timer = window.setTimeout(ready, 900);
    return () => window.clearTimeout(timer);
  }, [previous, ready, media]);

  useLayoutEffect(() => {
    setHidden(false);
    if (media === null) setPainted(undefined);
    const root = frame.current;
    if (!root) return;
    const stage = switching ? null : root.querySelector<HTMLElement>("[data-current] [role=region]");
    (stage ?? root).focus({ preventScroll: true });
  }, [src, switching]);

  const renderStage = (entry: Media, position: number, active: boolean) => {
    const url = source(entry);
    const { item } = entry;
    const onStageReady = active ? ready : ignoreReady;
    return (
      <div key={url} data-current={active || undefined} inert={!active || switching}
        className={`absolute inset-0 ${active && previous ? "invisible" : ""}`}>
        {item.kind === "image" ? (
          <ImageViewer open screen={screen} active={active && !switching} menuItems={menuItems} title={item.title} images={[{ src: url, alt: item.title }]}
            sequence={{ start: position, total }} index={position} onIndexChange={jump} onClose={close}
            onStageReady={onStageReady} />
        ) : (
          <MediaPlayer {...entry} menuItems={menuItems} index={position} total={total} jump={jump} close={close} src={url}
            repeatOne={repeatOne} setRepeatOne={setRepeatOne} preferences={preferences}
            autoStart={autoIndex === position} advance={advance} onReplay={() => pending.current?.abort()}
            active={active} fullscreen={fullscreen} toggleFullscreen={toggleFullscreen}
            onStageReady={onStageReady} onHiddenChange={setHidden} />
        )}
      </div>
    );
  };

  return (
    <Modal open variant="media" title={media?.item.title ?? previous?.media.item.title ?? t["imageViewer.title"]}
      onClose={close} scrollFade={false} closeOnEscape={!fullscreen} mediaControlsHidden={hidden}>
      <div ref={frame} tabIndex={-1} className="relative h-full w-full bg-base focus:outline-none"
        onKeyDown={event => {
          if (event.target instanceof HTMLInputElement && event.key.startsWith("Page")) return;
          if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
          if (event.key === "Escape" && fullscreen) {
            event.preventDefault();
            void toggleFullscreen();
          } else if (event.key === "PageUp" || event.key === "PageDown") {
            event.preventDefault();
            jump((index + (event.key === "PageUp" ? -1 : 1) + total) % total);
          }
        }}>
        {previous && renderStage(previous.media, previous.index, false)}
        {media && renderStage(media, index, true)}
        {!media && !previous && (
          <div className="flex h-full items-center justify-center text-secondary">
            {media === null ? <>
              {t["gallery.referenceMissing"]}
              <MediaViewerStage index={index} total={total} go={delta => jump((index + delta + total) % total)}>
                {null}
              </MediaViewerStage>
            </> : <TideLoader />}
          </div>
        )}
      </div>
    </Modal>
  );
}

function ignoreReady() {}
