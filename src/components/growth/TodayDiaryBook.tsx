import { memo, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { Lock, LockKeyhole, Star } from "lucide-react";
import { useT } from "../../i18n";
import { animateMotion, motionDurationMs, motionEasing } from "../../lib/motion";
import { useSettings } from "../../lib/settings";
import Button from "../Button";
import { DiaryWatermark } from "./TodayInk";
import paper from "../Desk.module.css";
import desk from "./TodayDesk.module.css";
import styles from "./TodayDiaryBook.module.css";

/** One reversible timeline: release the strap, look at the whole spread
 * while the lid turns, then move closer to the writing page if needed.
 * The editor has its final line width throughout. No page snapshots. */
function useBookTurn(locked: boolean, bound: boolean, active: boolean) {
  const book = useRef<HTMLDivElement>(null);
  const previous = useRef({ locked, bound });
  const running = useRef<Animation[]>([]);

  useLayoutEffect(() => {
    const page = book.current;
    return () => {
      for (const animation of running.current) animation.cancel();
      running.current = [];
      page?.removeAttribute("data-turning");
    };
  }, [active, bound]);

  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = { locked, bound };
    if (!active || !bound || !last.bound || last.locked === locked) return;
    const page = book.current;
    const board = page?.querySelector<HTMLElement>(`.${styles.board}`);
    const lining = page?.querySelector<HTMLElement>(`.${styles.lining}`);
    const shade = page?.querySelector<HTMLElement>(`.${styles.sweep}`);
    const strap = page?.querySelector<HTMLElement>(`.${styles.strap}`);
    const stage = page?.parentElement;
    if (!page || !stage || !board || !lining || !shade || !strap ||
        document.hidden || page.closest("[inert]") || !page.offsetWidth) return;
    const base = motionDurationMs("base");
    if (!base) return;
    if (running.current.some(animation => animation.playState === "running")) {
      for (const animation of running.current) animation.reverse();
      return;
    }

    // Only the hinge animation needs two full-size faces in a 3D context.
    page.setAttribute("data-turning", "");
    if (getComputedStyle(board).transformStyle !== "preserve-3d") {
      page.removeAttribute("data-turning");
      return;
    }

    const release = motionDurationMs("press") + base;
    const turn = motionDurationMs("emphasis") + motionDurationMs("slow");
    const settle = motionDurationMs("slow");
    const duration = release + turn + settle;
    const lift = release / duration;
    const land = (release + turn) / duration;
    const hinge = motionEasing("in-out");
    const options: KeyframeAnimationOptions = { duration, direction: locked ? "reverse" : "normal" };
    const frame = (x: number, scale: number) => `translateX(${x}px) scale(${scale})`;
    // The spine is the origin. Frame the closed book, then both equal leaves.
    function framing(width: number, leaf: number): Keyframe[] {
      const closed = frame((leaf - width) / 2, 1);
      const spread = frame(leaf - width / 2, Math.min(.94, width / (2 * leaf)));
      return [
        { transform: closed },
        { transform: closed, offset: lift * .65, easing: hinge },
        { transform: spread, offset: lift + (land - lift) * .72 },
        // Follow the wider writing page as the last part of the lid settles.
        { transform: spread, offset: land - (land - lift) * .12, easing: hinge },
        { transform: frame(0, 1) },
      ];
    }
    const angle = (degrees: number) => `perspective(var(--distance)) rotateY(${degrees}deg)`;
    const flat = angle(0), open = angle(-180), folded = angle(90);
    const camera = animateMotion(page, framing(stage.clientWidth, page.offsetWidth), options);
    const animations = [
      camera,
      animateMotion(board, [
        { transform: flat },
        { transform: flat, offset: lift, easing: hinge },
        { transform: open, offset: land },
        { transform: open },
      ], options),
      animateMotion(shade, [
        { transform: "scaleX(1)", opacity: 0 },
        { transform: "scaleX(1)", opacity: 0, offset: lift },
        { transform: "scaleX(.81)", opacity: 1, offset: lift + (land - lift) * .2 },
        { transform: "scaleX(0)", opacity: .25, offset: lift + (land - lift) * .47 },
        { transform: "scaleX(0)", opacity: 0 },
      ], options),
      animateMotion(lining, [
        { filter: "brightness(.76)" },
        { filter: "brightness(.76)", offset: lift + (land - lift) * .39 },
        { filter: "brightness(1)", offset: land },
        { filter: "brightness(1)" },
      ], options),
      animateMotion(strap, [
        { transform: flat },
        { transform: flat, offset: (release - base) / duration, easing: hinge },
        { transform: folded, offset: lift },
        { transform: folded },
      ], options),
    ];
    running.current = animations;
    // Reframe a split or tray resize without restarting the turn. Box sizes
    // here exclude the animated scale; the observer only lives for one turn.
    const observer = new ResizeObserver(() => {
      if (camera.effect instanceof KeyframeEffect && page.offsetWidth && stage.clientWidth) {
        camera.effect.setKeyframes(framing(stage.clientWidth, page.offsetWidth));
      }
    });
    observer.observe(stage);
    observer.observe(page);
    const done = () => {
      observer.disconnect();
      if (running.current !== animations) return;
      running.current = [];
      page.removeAttribute("data-turning");
    };
    void camera.finished.then(done, done);
  }, [locked, bound, active]);
  return book;
}

/** The barrel turns inside a fixed, satin-finished collar. */
const Escutcheon = memo(function Escutcheon() {
  const id = useId();
  return (
    <svg aria-hidden focusable="false" className={styles.plate} viewBox="0 0 96 66" fill="none">
      <defs>
        <linearGradient id={id} x1=".3" y1="0" x2=".55" y2="1">
          <stop stopColor="var(--metal)" />
          <stop offset=".32" stopColor="var(--worn)" />
          <stop offset=".82" stopColor="var(--metal)" />
          <stop offset="1" stopColor="var(--worn)" />
        </linearGradient>
        <linearGradient id={`${id}-rim`} x1=".2" y1="0" x2=".8" y2="1">
          <stop stopColor="var(--foil)" />
          <stop offset=".28" stopColor="var(--metal)" />
          <stop offset=".65" stopColor="var(--patina)" />
          <stop offset="1" stopColor="var(--worn)" />
        </linearGradient>
        <pattern id={`${id}-grain`} width="43" height="7" patternUnits="userSpaceOnUse">
          <path d="M0 1h27m7 0h9M13 4h28M5 6h12" stroke="var(--patina)" strokeWidth=".6" opacity=".28" />
          <path d="M3 2h9m17 0h13M0 5h20m4 0h19" stroke="var(--foil)" strokeWidth=".5" opacity=".25" />
        </pattern>
      </defs>
      <circle cx="48" cy="34" r="24" fill="var(--patina)" stroke="var(--cut)" />
      <circle cx="48" cy="33" r="23" fill={`url(#${id})`} stroke={`url(#${id}-rim)`} strokeWidth="2" />
      <circle cx="48" cy="33" r="22" fill={`url(#${id}-grain)`} />
      <circle cx="48" cy="33" r="17.5" fill="var(--cut)" stroke="var(--patina)" />
      <g className={styles.plug}>
        <circle cx="48" cy="33" r="16" fill={`url(#${id})`} stroke={`url(#${id}-rim)`} />
        <circle cx="48" cy="33" r="15.5" fill={`url(#${id}-grain)`} />
        <path d="M45.5 33.5a5 5 0 1 1 5 0L52 43H44Z" fill="var(--cut)" stroke="var(--foil)" strokeWidth=".85" />
      </g>
    </svg>
  );
});

/** The cap rests on the sewn loop. Highlights follow the taper of the barrel
 * and the spring clip casts a narrow shadow of its own on the cap. */
const BoundPen = memo(function BoundPen({ width }: { width: number }) {
  const id = useId();
  const enamel = `url(#${id}-enamel)`;
  const metal = `url(#${id}-metal)`;
  const clip = "M16 28Q16 24 20 24H28Q32 24 32 28L30 38C28 57 27 119 28 140Q29 148 24 157Q19 148 20 140C21 116 20 61 18 38Z";
  return (
    <div className={styles.penLoop} style={{ width }} aria-hidden>
      <svg viewBox="0 0 46 548" focusable="false">
        <defs>
          <linearGradient id={`${id}-enamel`}>
            <stop stopColor="var(--cut)" />
            <stop offset=".13" stopColor="var(--ink)" />
            <stop offset=".27" stopColor="var(--lacquer)" />
            <stop offset=".37" stopColor="var(--cloth)" />
            <stop offset=".65" stopColor="var(--ink)" />
            <stop offset=".85" stopColor="var(--cut)" />
            <stop offset=".96" stopColor="var(--cloth)" />
            <stop offset="1" stopColor="var(--ink)" />
          </linearGradient>
          <linearGradient id={`${id}-metal`}>
            <stop stopColor="var(--patina)" />
            <stop offset=".14" stopColor="var(--metal)" />
            <stop offset=".27" stopColor="var(--glint)" />
            <stop offset=".4" stopColor="var(--foil)" />
            <stop offset=".63" stopColor="var(--worn)" />
            <stop offset=".76" stopColor="var(--patina)" />
            <stop offset=".94" stopColor="var(--foil)" />
            <stop offset="1" stopColor="var(--worn)" />
          </linearGradient>
        </defs>
        <path d="M7 224H41C41 359 40 452 36 503C34 531 31 546 24 546S14 531 12 503C8 452 7 359 7 224Z"
          fill={enamel} stroke="var(--ink)" />
        <path d="M14 290Q14 444 18 499Q15 461 12 290Z" fill="var(--glint)" opacity=".32" />
        <path d="M11 488Q24 492 37 488L36.5 492Q24 496 11.5 492Z" fill={metal} />
        <path d="M15 511Q18 538 23 542" fill="none" stroke="var(--foil)" opacity=".44" />

        <path d="M4 220C4 163 4 77 6 39C7 16 12 2 24 2S41 16 42 39C44 77 44 163 44 220Q44 226 41 227Q24 230 7 227Q4 226 4 220Z"
          fill={enamel} stroke="var(--ink)" />
        <path d="M20 5Q11 12 11 44L12 44Q13 14 20 5M11 50Q9 140 11 193Q11 82 14 46Z"
          fill="var(--glint)" opacity=".46" />
        <path d="M8 20Q24 16 40 20L41 25Q24 22 7 25ZM4 196Q24 199 44 196V199Q24 202 4 199ZM4 205Q24 208 44 205V217Q24 220 4 217Z" fill={metal} />
        <path d="M4 207Q24 210 44 207M4 215Q24 218 44 215" fill="none" stroke="var(--patina)" opacity=".72" />
        <path d="M6 222Q24 226 42 222" fill="none" stroke="var(--thread)" />

        <path d={clip} fill="var(--cut)" opacity=".78" transform="translate(2 3)" />
        <path d={clip} fill={metal} stroke="var(--patina)" strokeWidth=".8" />
        <path d="M18 29Q24 26 30 29M21 44Q23 91 22 138" fill="none" stroke="var(--glint)" opacity=".68" />
        <path d="M24 31L27 37L24 44L21 37Z" fill="var(--ink)" stroke="var(--foil)" />
        <path d="M24 145V155" stroke="var(--patina)" />
        <circle cx="24" cy="144" r="1.55" fill="var(--patina)" />
      </svg>
    </div>
  );
});

/** The print doubles as an index pull, with no private data on the board. */
function CoastalPrint({ inIndex, onTurn }: { inIndex: boolean; onTurn: () => void }) {
  const id = useId();
  const { t } = useT();
  const label = inIndex ? t["growth.diary.returnPage"] : t["growth.diary.archive"];
  return (
    <Button variant="plain" size="xs" className={`${paper.stock} ${styles.photo}`}
      title={label} aria-label={label} aria-pressed={inIndex} onClick={onTurn}>
      <svg viewBox="0 0 120 110" aria-hidden focusable="false">
        <defs>
          <linearGradient id={id} x2=".22" y2="1">
            <stop stopColor="var(--cloth)" />
            <stop offset=".36" stopColor="var(--accent)" />
            <stop offset=".61" stopColor="var(--foil)" />
            <stop offset=".62" stopColor="var(--metal)" />
            <stop offset=".92" stopColor="var(--accent-2)" />
            <stop offset="1" stopColor="var(--cloth)" />
          </linearGradient>
          <path id={`${id}-pine`} d="M0 0-4 12-2 11-6 20-3 19-9 29-5 28-11 39-1 37-1 45H1V37L10 40 5 29 9 31 4 21 7 22 2 12 4 14Z" />
        </defs>
        <path fill={`url(#${id})`} d="M0 0H120V110H0Z" />
        <circle cx="76" cy="39" r="12" fill="var(--glint)" />
        <path d="M28 26q4-2 7 3 1-5 6-6m2-7q3 0 5 3 1-3 4-4" stroke="var(--cut)" fill="none" />
        <path d="M0 54 24 36 34 43 40 41 61 57 73 52 84 56 110 34 120 38V66H0Z" fill="var(--cloth)" opacity=".52" />
        <path d="m22 45 11-4 8 7 5-1 15 10m23-1 18-11 5 1 2-8" fill="none" stroke="var(--foil)" opacity=".43" />
        <path d="M0 44 19 50 25 48 51 61 67 65H0ZM120 46 94 59 85 59 76 65H120Z" fill="var(--cloth)" />
        <path d="M44 67h47m-24 3h15m-11 3h16m-22 4h12m-2 5h7m-18 2h11m-3 5h6M18 73h28m-9 8h18m36-9h20"
          stroke="var(--foil)" strokeLinecap="round" opacity=".84" />
        <g fill="var(--cut)">
          <path d="M0 75 16 76 29 84 40 86 53 100 88 99 96 89 115 84 120 78V110H0Z" />
          <use href={`#${id}-pine`} transform="translate(9 24) scale(1.36)" />
          <use href={`#${id}-pine`} transform="translate(23 44) scale(.94)" />
          <use href={`#${id}-pine`} transform="translate(34 61) scale(.65)" />
          <use href={`#${id}-pine`} transform="translate(113 39) scale(1.11)" />
          <use href={`#${id}-pine`} transform="translate(102 59) scale(.75)" />
        </g>
      </svg>
    </Button>
  );
}

/** The same ribbon marks one entry on the writing page and finds marked entries in the index. */
export function DiaryBookmark({ pressed, title, onClick }: {
  pressed: boolean;
  title: string;
  onClick: () => void;
}) {
  return (
    <Button variant="plain" size="icon-sm" className={desk.bookmark}
      aria-pressed={pressed} title={title} onClick={onClick}>
      <span aria-hidden className={desk.ribbon}>
        <Star size={15} strokeWidth={1.7} fill={pressed ? "currentColor" : "none"} />
      </span>
    </Button>
  );
}

interface Props {
  active: boolean;
  today: string;
  locked: boolean;
  bound: boolean;
  penWidth: number;
  centerPrompt: boolean;
  inIndex: boolean;
  onTurnIndex: () => void;
  onUnlock: () => void;
  onLock: () => void;
  children: ReactNode;
}

export default function TodayDiaryBook({
  active, today, locked, bound, penWidth, centerPrompt, inIndex, onTurnIndex, onUnlock, onLock, children,
}: Props) {
  const { t } = useT();
  const { values } = useSettings();
  const book = useBookTurn(locked, bound, active);
  const title = values.diary_cover_title.trim() || t["growth.diary.coverTitle"];
  const unlock = t["growth.diary.unlockToday"];
  return (
    <div className={`${styles.stage} relative flex min-h-0 min-w-0 flex-1`}>
      <div ref={book} className={`${styles.book} relative flex min-h-0 min-w-0 flex-1`}
        data-locked={locked || undefined} data-bound={bound || undefined}>
        <section
          inert={locked}
          className={`${paper.stock} ${desk.letter} relative min-h-0 min-w-0 flex-1 ${
            centerPrompt
              ? "grid grid-cols-1 grid-rows-[minmax(min-content,1fr)_auto_minmax(0,1fr)] overflow-y-auto"
              : "flex flex-col"
          }`}
        >
          {/* Keep the paper for the return turn, never the private page. */}
          {!locked && children}
        </section>
        {bound && (
          <>
            {penWidth > 0 && <BoundPen width={penWidth} />}
            <div aria-hidden className={styles.sweep} />
            <div className={styles.board}>
              <div className={styles.face} inert={!locked}>
                <div className={styles.imprint}>
                  <h2 className={styles.title} data-long={title.length > 12 || undefined}>{title}</h2>
                  <time dateTime={today}>{today.replace(/-/g, " · ")}</time>
                </div>
                <DiaryWatermark className={styles.engraving} strength={1} />
                <span className={styles.keeper} aria-hidden />
              </div>
              <div className={styles.lining} inert={locked}>
                <div className={`${paper.stock} ${styles.flyleaf}`}>
                  <div className={styles.sleeve}>
                    <CoastalPrint inIndex={inIndex} onTurn={onTurnIndex} />
                    <div className={styles.pocket} aria-hidden />
                  </div>
                  <Button variant="plain" size="icon-sm" className={styles.closeBook}
                    title={t["growth.diary.lock"]} onClick={onLock}>
                    <Lock size={16} aria-hidden />
                  </Button>
                </div>
              </div>
              <span className={styles.edge} aria-hidden />
            </div>
            <Button variant="plain" size="icon-sm" className={styles.strap}
              inert={!locked} title={unlock} aria-label={unlock} aria-haspopup="dialog" onClick={onUnlock}>
              <span className={styles.leather} aria-hidden />
              <Escutcheon />
              <LockKeyhole className={styles.simpleLock} aria-hidden size={22} />
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
