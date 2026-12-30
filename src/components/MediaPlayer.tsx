import { useMediaControls } from "../lib/useMediaViewer";
import { menuIcon } from "../lib/objectLinks";
import type { MenuItem } from "./ContextMenu";
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { ExternalLink, Maximize, Minimize, Music, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useT } from "../i18n";
import { shortcutTitle } from "../lib/useShortcuts";
import { formatMediaTime, thumbnail } from "../lib/mediaAccess";
import { useToast } from "../lib/toast";
import Button from "./Button";
import AudioCover from "./AudioCover";
import desk from "./Desk.module.css";
import type { ViewerProps } from "./GalleryViewer";
import MediaViewerStage, { MediaLoadError } from "./MediaViewerStage";
import styles from "./MediaViewerStage.module.css";
import SelectButton from "./SelectButton";
import { Slider } from "./Slider";

const rates = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map(rate => ({ value: String(rate), label: rate + "×" }));

interface PlayerProps extends ViewerProps {
  repeatOne: boolean;
  setRepeatOne: (value: boolean) => void;
  preferences: { current: { volume: number; muted: boolean; rate: number } };
  autoStart: boolean;
  advance: () => void;
  onReplay: () => void;
  src: string;
  menuItems?: MenuItem[];
  active: boolean;
  fullscreen: boolean;
  toggleFullscreen: () => Promise<void>;
  onStageReady: () => void;
  onHiddenChange: (hidden: boolean) => void;
}

export default function MediaPlayer({ view, session, item, index, total, jump, src, active,
  repeatOne, setRepeatOne, preferences, autoStart, advance, onReplay,
  menuItems, fullscreen, toggleFullscreen, onStageReady, onHiddenChange }: PlayerProps) {
  const { t } = useT();
  const toast = useToast();
  const stage = useRef<HTMLDivElement>(null);
  const element = useRef<HTMLVideoElement>(null);
  const click = useRef<number | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const audio = item.kind === "audio";
  const poster = audio ? undefined : thumbnail(view, item.id);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);

  const controls = useMediaControls(stage, { fullscreen, toggleFullscreen }, !audio && (playing || fullscreen) && !failed, active, src, menuItems);
  const { reveal, hide, screenLabel } = controls;
  const [boost, setBoost] = useState(false);
  const held = useRef<{ key: string; timer: number; prior?: number } | null>(null);
  useLayoutEffect(() => {
    const video = element.current;
    if (!active || !video) return;
    const release = (event?: globalThis.KeyboardEvent) => {
      const press = held.current;
      if (!press || (event && press.key !== event.key.toLowerCase())) return;
      held.current = null;
      window.clearTimeout(press.timer);
      if (press.prior !== undefined) {
        video.playbackRate = press.prior;
        setBoost(false);
      } else if (event && Number.isFinite(video.duration)) {
        const delta = press.key === "arrowright" ? 5 : -5;
        video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + delta));
      }
    };
    const cancel = () => release();
    window.addEventListener("keyup", release, true);
    window.addEventListener("blur", cancel);
    document.addEventListener("visibilitychange", cancel);
    video.addEventListener("pause", cancel);
    video.addEventListener("error", cancel);
    return () => {
      cancel();
      window.removeEventListener("keyup", release, true);
      window.removeEventListener("blur", cancel);
      document.removeEventListener("visibilitychange", cancel);
      video.removeEventListener("pause", cancel);
      video.removeEventListener("error", cancel);
    };
  }, [active, src]);

  useLayoutEffect(() => {
    const video = element.current;
    if (!video) return;
    const prefs = preferences.current;
    video.volume = prefs.volume;
    video.muted = prefs.muted;
    video.defaultPlaybackRate = prefs.rate;
    video.src = src;
    video.playbackRate = prefs.rate;
    setVolume(prefs.volume);
    setMuted(prefs.muted);
    setRate(prefs.rate);
    return () => {
      window.clearTimeout(click.current);
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [src, preferences]);

  useLayoutEffect(() => {
    if (!active) {
      window.clearTimeout(click.current);
      element.current?.pause();
      return;
    }
    reveal();
  }, [active, fullscreen, reveal]);

  useLayoutEffect(() => {
    if (!active) return;
    if (!poster) { onStageReady(); return; }
    // Metadata alone does not mean the poster can be painted.
    const image = new Image();
    image.onload = image.onerror = onStageReady;
    image.src = poster;
    return () => { image.onload = image.onerror = null; };
  }, [active, poster, onStageReady]);

  const togglePlay = () => {
    const video = element.current;
    if (!video || failed) return;
    if (!video.paused) video.pause();
    else void video.play().catch(error => {
      if (error.name !== "AbortError" && video === element.current) setFailed(true);
    });
  };
  const seek = (value: number) => {
    if (duration && element.current) element.current.currentTime = Math.max(0, Math.min(duration, value));
  };
  const changeVolume = (value: number) => {
    const video = element.current;
    if (!video) return;
    video.volume = Math.max(0, Math.min(1, value));
    video.muted = false;
  };
  const toggleMute = () => {
    const video = element.current;
    if (!video) return;
    if (!video.volume) changeVolume(1);
    else video.muted = !video.muted;
  };
  const external = () => {
    element.current?.pause();
    void window.desktop.galleryMedia(session, { op: "play", view, id: item.id })
      .catch(() => toast(t["gallery.playerFailed"], "error"));
  };
  const go = (delta: number) => {
    if (total > 1) jump((index + delta + total) % total);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    reveal();
    if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing ||
        controls.menuOpen || event.defaultPrevented || stage.current?.querySelector("[aria-expanded=true]")) return;
    const video = element.current;
    if (!video) return;
    const key = event.key.toLowerCase();
    if (event.target instanceof HTMLInputElement && (key.startsWith("arrow") || key.startsWith("page"))) return;
    if (key === " " && event.target instanceof HTMLButtonElement) return;
    switch (key) {
      case " ": if (!event.repeat) togglePlay(); break;
      case "arrowleft":
      case "arrowright":
        if (!event.repeat && !held.current) {
          if (video.paused) seek(video.currentTime + (key === "arrowright" ? 5 : -5));
          else held.current = { key, timer: window.setTimeout(() => {
            const press = held.current;
            if (!press || video.paused) return;
            press.prior = video.playbackRate;
            video.playbackRate = 3;
            setBoost(true);
          }, 350) };
        }
        break;
      case "arrowup": changeVolume((muted ? 0 : volume) + 0.05); break;
      case "arrowdown": changeVolume((muted ? 0 : volume) - 0.05); break;
      case "m": if (!event.repeat) toggleMute(); break;
      case "f": if (!event.repeat) void toggleFullscreen(); break;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
  };

  const playLabel = playing ? t["media.pause"] : t["media.play"];
  const silent = muted || !volume;
  const muteLabel = silent ? t["media.unmute"] : t["media.mute"];
  useLayoutEffect(() => {
    if (active) onHiddenChange(hide);
  }, [active, hide, onHiddenChange]);
  return (
    <div ref={stage} tabIndex={0} role="region" aria-label={item.title}
      className={`relative h-full min-h-0 select-none bg-base focus:outline-none ${hide ? "cursor-none" : ""}`}
      onContextMenu={controls.onContextMenu} onKeyDown={onKeyDown} onPointerMove={reveal} onPointerDownCapture={reveal}
      onPointerUp={event => {
        reveal();
        const target = event.target;
        if (target instanceof HTMLInputElement) requestAnimationFrame(() => {
          if (document.activeElement === target) stage.current?.focus({ preventScroll: true });
        });
      }} onPointerCancel={reveal} onFocus={event => {
        if (event.target !== stage.current) reveal();
      }}>
      <video ref={element} loop={repeatOne} autoPlay={active && autoStart}
        onEnded={() => { if (active && !repeatOne) advance(); }}
        className={failed ? "hidden" : audio ? "h-full w-full opacity-0" : "h-full w-full object-contain"} preload="metadata"
        poster={poster} onLoadedData={onStageReady}
        onClick={() => {
          stage.current?.focus();
          window.clearTimeout(click.current);
          click.current = window.setTimeout(togglePlay, 240);
        }}
        onDoubleClick={() => {
          window.clearTimeout(click.current);
          void toggleFullscreen();
        }}
        onPlay={({ currentTarget }) => {
          if (!active) { currentTarget.pause(); return; }
          onReplay();
          setPlaying(true);
          reveal();
        }}
        onPause={() => setPlaying(false)}
        onDurationChange={({ currentTarget: video }) => setDuration(Number.isFinite(video.duration) ? video.duration : 0)}
        onVolumeChange={({ currentTarget: video }) => {
          if (!active) return;
          preferences.current.muted = video.muted;
          preferences.current.volume = video.volume;
          setMuted(video.muted);
          setVolume(video.volume);
        }}
        onRateChange={event => {
          if (active && held.current?.prior === undefined) {
            preferences.current.rate = event.currentTarget.playbackRate;
            setRate(event.currentTarget.playbackRate);
          }
        }}
        onError={() => { setFailed(true); onStageReady(); }} />
      {audio && !failed && <div className={`${desk.materials} ${styles.album} pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-4 px-16 pb-28 pt-14`}>
        <div className={`${desk.stock} ${styles.sleeve} relative grid place-items-center`}>
          <AudioCover view={view} id={item.id} size={768}
            className="absolute inset-0 h-full w-full object-contain"
            fallback={<Music className="size-1/4 text-secondary" />} />
        </div>
        <span className="max-w-full truncate text-section font-semibold text-primary">{item.title}</span>
      </div>}
      {controls.menu([
        ...(failed ? [] : [
          { label: playLabel, icon: menuIcon(playing ? Pause : Play), onClick: togglePlay },
          { label: muteLabel, icon: menuIcon(silent ? VolumeX : Volume2), shortcut: "M", onClick: toggleMute },
        ]),
        { label: t["gallery.player"], icon: menuIcon(ExternalLink), onClick: external },
      ])}
      {boost && <div role="status" className="pointer-events-none absolute inset-x-0 top-14 flex justify-center">
        <span data-glass-surface className="rounded-control bg-surface px-3 py-1 text-caption text-primary shadow-popover">{t["media.boost"]}</span>
      </div>}
      {failed && <MediaLoadError message={t["gallery.unsupported"]} />}
      <MediaViewerStage index={index} total={total} go={go} hidden={hide}
        caption={audio && !failed ? undefined : item.title}
        progress={!failed && duration > 0 && (
          <PlaybackProgress element={element} src={audio ? undefined : src} duration={duration}
            active={active && !hide} seek={seek} />
        )}>
        {!failed && <>
          <Button variant="ghost" size="icon-sm" title={playLabel + " · " + t["media.holdHint"]} aria-label={playLabel} onClick={togglePlay}>
            {playing ? <Pause size={16} /> : <Play size={16} />}
          </Button>
          <div data-media-volume className="group/volume relative shrink-0">
            <Button variant="ghost" size="icon-sm" title={shortcutTitle(muteLabel, "M")} aria-label={muteLabel} onClick={toggleMute}>
              {silent ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </Button>
            <div className="invisible absolute bottom-full left-1/2 z-10 -translate-x-1/2 pb-2 group-hover/volume:visible group-has-[:focus-visible]/volume:visible group-has-[input:active]/volume:visible">
              <div className="flex h-[min(13rem,55vh)] w-9 items-center justify-center rounded-control border border-line bg-surface shadow-popover">
                <Slider className="w-[min(13rem,55vh)] shrink-0 -rotate-90 !gap-1 pl-3 pr-2" ariaLabel={t["media.volume"]} min={0} max={1} step={0.01}
                  value={muted ? 0 : volume} format={v => <span className="grid h-6 w-6 rotate-90 place-items-center">{Math.round(v * 100)}</span>}
                  onPreview={v => { if (v !== null) changeVolume(v); }} onChange={changeVolume} />
              </div>
            </div>
          </div>
          <div className="flex-1" />
          <SelectButton variant="pill" className="w-32 shrink-0" side="top" keyboard ariaLabel={t["media.mode"]}
            options={[{ value: "sequence", label: t["media.sequence"] }, { value: "repeatOne", label: t["media.repeatOne"] }]}
            value={repeatOne ? "repeatOne" : "sequence"} onChange={value => setRepeatOne(value === "repeatOne")} />
          <SelectButton variant="pill" className="w-28 shrink-0" side="top" keyboard disabled={boost} ariaLabel={t["media.rate"]}
            options={rates} value={String(rate)} onChange={value => {
              if (element.current) element.current.playbackRate = Number(value);
            }} />
        </>}
        <Button variant="ghost" size="icon-sm" title={t["gallery.player"]} aria-label={t["gallery.player"]} onClick={external}>
          <ExternalLink size={16} />
        </Button>
        <Button variant="ghost" size="icon-sm" title={shortcutTitle(screenLabel, "F")} aria-label={screenLabel} onClick={toggleFullscreen}>
          {fullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
        </Button>
      </MediaViewerStage>
    </div>
  );
}

function PlaybackProgress({ element, src, duration, active, seek }: {
  element: RefObject<HTMLVideoElement | null>; src?: string; duration: number; active: boolean;
  seek: (value: number) => void;
}) {
  const { t } = useT();
  const bar = useRef<HTMLDivElement>(null);
  const [time, setTime] = useState(0);
  const seeking = useRef(false);
  const [point, setPoint] = useState<{ x: number; time: number } | null>(null);
  // Only the visible progress bar needs playback ticks. Resync before it
  // reappears without re-rendering the cover, menus or controls on each tick.
  useLayoutEffect(() => {
    const video = element.current;
    if (!active || !video) {
      setPoint(null);
      seeking.current = false;
      return;
    }
    const sync = () => { if (!seeking.current) setTime(video.currentTime); };
    sync();
    video.addEventListener("timeupdate", sync);
    return () => video.removeEventListener("timeupdate", sync);
  }, [active, element]);
  return (
    <div ref={bar} className="relative flex items-center gap-3 px-2 pt-2 pb-1">
      <Slider className="min-w-0 flex-1 flex-row-reverse" ariaLabel={t["media.seek"]} min={0} max={duration}
        step={0.01} value={time} onPreview={value => { seeking.current = value !== null; }} onChange={seek}
        onHover={hover => {
          const rect = bar.current?.getBoundingClientRect();
          setPoint(hover && rect ? { x: hover.clientX - rect.left, time: hover.value } : null);
        }}
        format={value => (
          <span className="grid text-left">
            <span aria-hidden="true" className="invisible col-start-1 row-start-1">{formatMediaTime(duration)}</span>
            <span className="col-start-1 row-start-1">{formatMediaTime(value)}</span>
          </span>
        )} />
      <span className="text-caption tabular-nums text-tertiary">{formatMediaTime(duration)}</span>
      {active && point && <div data-glass-surface data-media-preview aria-hidden="true"
        style={{ left: `clamp(5rem, ${point.x}px, 100% - 5rem)` }}
        className="pointer-events-none absolute bottom-full mb-2 w-40 -translate-x-1/2 overflow-hidden rounded-control border border-line bg-surface text-center text-caption tabular-nums shadow-popover">
        {src && <PreviewFrame src={src} time={point.time} />}
        {formatMediaTime(point.time)}
      </div>}
    </div>
  );
}

// One muted decoder per hover. Coalesce pointer moves while a seek is in flight.
function PreviewFrame({ src, time }: { src: string; time: number }) {
  const frame = useRef<HTMLVideoElement>(null);
  const target = useRef(time);
  const [failed, setFailed] = useState(false);
  function sync(video: HTMLVideoElement) {
    if (!video.readyState || video.seeking || !Number.isFinite(video.duration)) return;
    const next = Math.min(target.current, Math.max(0, video.duration - 0.01));
    if (Math.abs(next - video.currentTime) > 0.04) video.currentTime = next;
  }
  useLayoutEffect(() => {
    target.current = time;
    if (frame.current) sync(frame.current);
  }, [time]);
  useLayoutEffect(() => {
    const video = frame.current!;
    const timer = window.setTimeout(() => { video.src = src; }, 100);
    return () => {
      window.clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
    };
  }, [src]);
  return <video ref={frame} muted preload="auto" playsInline disablePictureInPicture
    className={failed ? "hidden" : "aspect-video w-full object-contain"}
    onLoadedMetadata={event => sync(event.currentTarget)} onSeeked={event => sync(event.currentTarget)}
    onError={() => setFailed(true)} />;
}
