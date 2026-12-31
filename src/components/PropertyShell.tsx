import { memo, useId, useLayoutEffect, useRef, type ClipboardEventHandler, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { useT } from "../i18n";
import { localDateFromStamp } from "../lib/dates";
import { PropertiesIcon } from "../lib/objectLinks";
import type { ObjectKind } from "../shared/models";
import { CompassRose } from "./IslandBrand";
import Modal from "./Modal";
import desk from "./Desk.module.css";
import styles from "./PropertyShell.module.css";

type StampKind = Exclude<ObjectKind, "media"> | "image" | "video" | "audio";

// The same engraved horizon runs through the set. Only the foreground plate
// changes. All ink, the unprinted paper and the second pass come from the theme.
function Coast({ kind }: { kind: StampKind }) {
  switch (kind) {
    case "note": return <>
      <path d="M40 28 5 17V32L40 30ZM49 28 85 17V32L49 30Z" fill="var(--print-light)" />
      <path d="M13 66 22 60 31 58 42 53 58 56 70 65Z M35 60 40 34H49L54 59ZM36 33H53V36H36ZM37 25 44 19 52 25ZM39 26H50V33H39Z" />
      <path d="M42 36H47L48 42H41ZM40 48H49L50 53H39ZM41 27H48V32H41Z" fill="var(--stamp-paper)" />
      <path d="M44.5 16V21M36 32V29M53 32V29M35 37H54" fill="none" stroke="currentColor" strokeWidth="1.3" />
    </>;
    case "pdf": return <>
      <path d="M12 59H76L65 67H24ZM42 19 17 56 42 53ZM47 24Q64 35 71 55L47 51Z" />
      <path d="M44 16V60M27 34H57M20 61H64" stroke="currentColor" strokeWidth="1.5" />
      <path d="M44 16 62 19 44 23Z" fill="var(--print-light)" />
      <path d="M40 28 25 51 40 50ZM50 32Q61 41 66 51L50 48Z" fill="var(--stamp-paper)" />
    </>;
    case "canvas": return <g transform="translate(45 42)">
      <circle r="29" fill="var(--stamp-paper)" stroke="currentColor" />
      <circle r="26" fill="none" stroke="var(--print-light)" strokeWidth="3" strokeDasharray="1.3 2.1" />
      <g transform="rotate(18) scale(1.64)"><g transform="translate(-16 -16)"><CompassRose /></g></g>
    </g>;
    case "image": return <>
      <circle cx="44" cy="42" r="14" fill="var(--print-light)" />
      <path fillRule="evenodd" d="M5 66V36L18 20 40 17 63 23 74 35 80 59 85 67H58L62 50 57 38 47 33 35 35 27 45 23 66Z" />
      <path d="M12 37 21 24 39 20 27 25ZM62 29 70 38 74 56 68 40Z" fill="var(--stamp-paper)" />
    </>;
    case "audio": return <>
      <path d="M20 57H69L62 67H28ZM30 54 40 36H49L59 54ZM38 30H51V35H38Z" />
      <circle cx="44.5" cy="25" r="4" fill="var(--print-light)" />
      <path d="M34 17Q28 25 34 33M55 17Q61 25 55 33M27 12Q16 25 27 38M62 12Q73 25 62 38" stroke="currentColor" strokeWidth="2" fill="none" />
      <path d="M43 39 37 51H52L46 39ZM30 60H60V62H30Z" fill="var(--stamp-paper)" />
    </>;
    case "video": return <>
      <path d="M8 57Q28 70 42 42C30 39 21 32 21 19Q36 20 48 32 53 16 75 14 71 35 54 42 47 72 19 67Z" />
      <path d="M45 39Q29 33 26 24M52 36Q61 24 70 20M32 63Q44 59 47 46" fill="none" stroke="var(--stamp-paper)" strokeWidth="1.5" />
      <path d="M48 67Q54 54 68 56L57 61 81 59 62 67Z" fill="var(--print-light)" />
    </>;
    case "task": return <>
      <path d="M10 35 79 15 54 59 40 46 29 54 27 42Z" />
      <path d="M23 36 69 21 30 40ZM34 43 69 23 40 45 32 50Z" fill="var(--stamp-paper)" />
      <path d="M31 55C10 74 0 42 14 46S17 73 7 73" stroke="currentColor" strokeDasharray="3 2" strokeWidth="1.6" fill="none" />
    </>;
    case "capability": return <>
      <path d="M12 67Q44 46 78 67ZM45 47Q16 45 17 23 43 22 45 47ZM45 39Q45 14 71 14 72 35 45 39Z" />
      <path d="M45 61V36" stroke="currentColor" strokeWidth="3" />
      <path d="M45 47 25 29M45 39 63 21" stroke="var(--stamp-paper)" strokeWidth="1.5" />
    </>;
    case "challenge": return <>
      <path d="M5 65 22 42 30 48 47 28 58 45 66 39 85 65Z" />
      <path d="M47 31V12" stroke="currentColor" strokeWidth="2" />
      <path d="M48 12 67 16 48 21Z" fill="var(--print-light)" />
      <path d="M23 62 47 32 40 48 46 45ZM51 42 67 61 62 59Z" fill="var(--stamp-paper)" />
    </>;
    case "artifact": return <>
      <path d="M45 62C33 58 16 49 14 34Q11 23 25 23 29 12 39 16 45 9 52 16 64 12 66 23 83 21 75 37 68 53 45 62Z" />
      <path d="M45 60 23 30M45 60 34 21M45 60V18M45 60 56 21M45 60 67 30" stroke="var(--stamp-paper)" strokeWidth="2" />
      <circle cx="45" cy="56" r="10" fill="var(--print-light)" stroke="currentColor" strokeWidth="2" />
      <circle cx="42" cy="53" r="3" fill="var(--stamp-paper)" />
    </>;
    case "season": return <>
      <path d="M52 14A22 22 0 1 0 67 44 22 22 0 0 1 52 14Z" />
      <path fill="var(--print-light)" d="M61 19 63 26 70 28 63 30 61 37 59 30 52 28 59 26ZM16 21 18 25 22 27 18 29 16 34 14 29 10 27 14 25Z" />
    </>;
  }
}

// File and record previews carry the same print as the property envelope.
export const PostageStamp = memo(function PostageStamp({ kind }: { kind: StampKind }) {
  const { t } = useT();
  return (
    <svg aria-hidden viewBox="0 0 90 104" className={styles.stamp} fill="currentColor">
      <rect x="5" y="5" width="80" height="94" stroke="currentColor" strokeWidth="2" fill="none" />
      <path d="M7 7H83V76H7Z" opacity=".1" />
      <path d="M9 14H37M12 17H30M70 27H81M65 30H76M7 38H26M10 41H19" stroke="currentColor" opacity=".32" />
      <path d="M6 60 18 53 29 56 39 51 46 56 66 49 84 56V64H6Z" opacity=".48" />
      <path d="M6 62H84V77H6Z" opacity=".32" />
      <Coast kind={kind} />
      <path d="M6 64H20M64 64H84M14 68H44M48 68H75M6 71H28M33 71H61M68 72H84M17 74H44M56 75H75" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5 78H85V98H5Z" />
      <text x="45" y="92" textAnchor="middle" fill="var(--stamp-paper)" fontFamily="var(--font-display)" fontWeight="600" fontSize="12" letterSpacing="2">{t["nav.brand"].toUpperCase()}</text>
    </svg>
  );
});

const Postage = memo(function Postage({ kind, date, links }: { kind: StampKind; date?: string; links?: number }) {
  const { t, lang } = useT();
  const arc = useId();
  const day = localDateFromStamp(date).replace(/-/g, ".");
  const mark = links == null ? day || t["nav.brand"] : String(links).padStart(3, "0");
  return <div aria-hidden className={styles.postage}>
    <div className={styles.perforation}><PostageStamp kind={kind} /></div>
    <svg key={mark} className={styles.cancel} data-linked={links != null || undefined}
      viewBox="0 0 154 88" fill="none" stroke="currentColor" strokeWidth="1.5">
      {[0, 7, 14, 21].map(y => <path key={y} transform={`translate(0 ${y})`} d="M79 33c26 -10 45 10 71 0" />)}
      <circle cx="42" cy="43" r="37" strokeWidth="2" />
      <circle cx="42" cy="43" r="33.5" strokeDasharray="1.5 2" />
      <path id={arc} d="M15 43A27 27 0 0 1 69 43" stroke="none" />
      <text fill="currentColor" stroke="none" fontWeight="600" fontSize={lang === "en" ? 8 : 10} letterSpacing={lang === "en" ? ".6" : "1.2"}>
        <textPath href={`#${arc}`} startOffset="50%" textAnchor="middle">{t[links == null ? "properties.post" : "relations.manual"]}</textPath>
      </text>
      <path d="M11 35H73M11 51H73M21 62H30M54 62H63" />
      <text x="42" y="46.5" textAnchor="middle" fontFamily="var(--font-mono)" fontSize={links == null ? 9.5 : 12}
        letterSpacing={links == null ? 0 : 2} fontWeight="600" fill="currentColor" stroke="none">{mark}</text>
      <g transform="translate(33 53) scale(.56)"><CompassRose /></g>
    </svg>
  </div>;
});

/** The address is editable on the front, read-only on the routing slip. */
export default function PropertyShell({ title, icon, actions, tabs, close, footer, children, creating,
  kind, date, links, address, onPaste, busy }: {
  title: string; icon?: LucideIcon; actions?: ReactNode; tabs?: ReactNode; close: () => void;
  footer?: ReactNode; children: ReactNode; creating?: boolean;
  kind?: StampKind; date?: string; links?: number | null; address?: ReactNode;
  onPaste?: ClipboardEventHandler<HTMLDivElement>; busy?: boolean;
}) {
  const envelope = useRef<HTMLDivElement>(null);
  const routing = links !== undefined; // null until the manual list arrives
  const previous = useRef(routing);
  useLayoutEffect(() => {
    if (previous.current === routing) return;
    previous.current = routing;
    // Allow Modal's single scrollport to return to the address on a page turn.
    envelope.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [routing]);
  return <Modal open size={creating ? "md" : "lg"} title={title} icon={icon ?? PropertiesIcon}
    scrollIndicator={tabs || routing ? "scrollbar" : "fade"}
    onClose={close} headerActions={actions} headerTabs={tabs} footer={footer} onPaste={onPaste}>
    <div ref={envelope} className={styles.envelope} inert={busy}>
      <div className={`${desk.stock} ${styles.letter}`}>
        {address && <div className={styles.address}>
          <div className="min-w-0 flex-1">{address}</div>
          {kind && <Postage kind={kind} date={date} links={links ?? undefined} />}
        </div>}
        <div className="flex min-w-0 flex-col gap-4">{children}</div>
      </div>
    </div>
  </Modal>;
}
