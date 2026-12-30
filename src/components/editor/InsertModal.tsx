import { displays, referenceSource, type ReferenceDisplay } from "../../lib/objectMarkdown";
import SegmentedToggle from "../SegmentedToggle";
import { useRef, useState, type KeyboardEvent } from "react";
import { Eye, Link2, Plus } from "lucide-react";
import { useT } from "../../i18n";
import Button from "../Button";
import ObjectPicker from "../ObjectPicker";
import { RECEIVER_WIDTH, ReceiverKeys } from "../SearchReceiver";
import Input from "../Input";
import ItemRow from "../ItemRow";
import Modal from "../Modal";

import SelectButton from "../SelectButton";
import NumericInput from "../NumericInput";

import { serializeEmbedSpec } from "../embeds/model";
import { insertTypes, type InsertContent, type InsertDialogKind, type InsertKind } from "./insertContent";
import { COMMON_CODE_LANGUAGES } from "./codeLanguages";
import { CALLOUT_DEFAULT_TITLES, CALLOUT_TYPES } from "./callouts";
import { calloutIcon } from "./calloutIcons";

// Only allow schemes the OS can hand off safely; anything else (javascript:,
// file:, data:) is rejected before it reaches shell.openExternal.
export function normalizeTargetUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withScheme);
    return url.protocol === "http:" || url.protocol === "https:" || url.protocol === "mailto:"
      ? withScheme
      : null;
  } catch {
    return null;
  }
}

const displayIcons = { inline: Link2, preview: Eye };

const GRID_ROWS = 6;
const GRID_COLS = 8;

interface TableSize { rows: number; cols: number }

function TableSizeGrid({ value, onInsert }: { value: TableSize | null; onInsert: (size: TableSize) => void }) {
  const { t } = useT();
  const grid = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<TableSize | null>(null);
  const [focused, setFocused] = useState<TableSize | null>(null);
  const preview = hovered ?? focused ?? value;
  const inGrid = preview && preview.rows <= GRID_ROWS && preview.cols <= GRID_COLS;
  const tabStop = focused ?? {
    rows: Math.min(value?.rows ?? 1, GRID_ROWS),
    cols: Math.min(value?.cols ?? 1, GRID_COLS),
  };
  const describe = ({ rows, cols }: TableSize) =>
    t["insert.tableSize"].replace("{rows}", String(rows)).replace("{cols}", String(cols));

  const moveFocus = (event: KeyboardEvent<HTMLButtonElement>, row: number, col: number) => {
    const dy = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    const dx = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!dy && !dx) return;
    event.preventDefault();
    setHovered(null);
    const nextRow = Math.max(1, Math.min(row + dy, GRID_ROWS));
    const nextCol = Math.max(1, Math.min(col + dx, GRID_COLS));
    grid.current?.querySelector<HTMLButtonElement>(`[data-size-cell="${nextRow}-${nextCol}"]`)?.focus();
  };

  return (
    <div className="grid justify-items-center gap-2">
      <div role="status" className="text-body font-medium tabular-nums text-primary">
        {preview ? describe(preview) : t["insert.tableGrid"]}
      </div>
      <div ref={grid} role="grid" aria-label={t["insert.tableGrid"]} className="grid w-full max-w-72 gap-1"
        onPointerLeave={() => setHovered(null)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocused(null);
        }}>
        {Array.from({ length: GRID_ROWS }, (_, rowIndex) => (
          <div role="row" key={rowIndex} className="grid grid-cols-8 gap-1">
            {Array.from({ length: GRID_COLS }, (_, colIndex) => {
              const rows = rowIndex + 1;
              const cols = colIndex + 1;
              const size = { rows, cols };
              const selected = Boolean(inGrid && rows <= preview.rows && cols <= preview.cols);
              return (
                <div role="gridcell" aria-selected={selected} key={cols}>
                  <Button type="button" variant="secondary" size="icon-sm"
                    className={`!h-auto !w-full aspect-square ${selected ? "theme-active" : ""}`}
                    tabIndex={rows === tabStop.rows && cols === tabStop.cols ? 0 : -1}
                    aria-label={describe(size)} data-size-cell={`${rows}-${cols}`}
                    onPointerEnter={(event) => { if (event.pointerType !== "touch") setHovered(size); }}
                    onFocus={() => setFocused(size)} onKeyDown={(event) => moveFocus(event, rows, cols)}
                    onClick={() => onInsert(size)} />
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

interface Props {
  /** Omit the vault for standalone Markdown fields. */
  vaultPath?: string;
  allowObjects?: boolean;
  initialDisplay?: ReferenceDisplay;
  initialKind?: InsertDialogKind;
  allowCallout?: boolean;
  onInsert: (content: InsertContent) => void;
  onChooseImmediate?: (kind: "image" | "math") => void;
  onClose: () => void;
}

export default function InsertModal({
  vaultPath,
  allowCallout = true,
  allowObjects = false,
  initialDisplay = "inline",
  initialKind,
  onInsert,
  onChooseImmediate,
  onClose,
}: Props) {
  const { t } = useT();
  const kindOptions = insertTypes(vaultPath === undefined, allowCallout, allowObjects);
  const [display, setDisplay] = useState(initialDisplay);
  const [selected, setKind] = useState<InsertDialogKind | null>(initialKind ?? null);
  const selectedOption = kindOptions.find(option => option.kind === selected);
  const kind = selectedOption?.kind ?? null;
  const input = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [rows, setRows] = useState("3");
  const [cols, setCols] = useState("3");
  const [language, setLanguage] = useState("text");
  const [calloutType, setCalloutType] = useState("note");
  const [title, setTitle] = useState("");
  const validTable = Number(rows) >= 1 && Number(rows) <= 50 && Number(cols) >= 1 && Number(cols) <= 20;

  const insert = (content: InsertContent) => {
    onInsert(content);
    onClose();
  };
  const insertEmbed = (syntax: string) => insert({ kind: "embed", syntax });

  const choose = (next: InsertKind) => {
    if (next === "image" || next === "math") { onChooseImmediate?.(next); return; }
    setKind(next);
  };

  const normalizedUrl = normalizeTargetUrl(url);

  const insertLink = () => {
    if (!normalizedUrl) return;
    if (vaultPath === undefined) {
      insert({ kind: "link", url: normalizedUrl, label: label.trim() });
      return;
    }
    insertEmbed(`![[${serializeEmbedSpec({ kind: "link", target: normalizedUrl, label: label.trim() || undefined, size: null })}]]`);
  };

  const insertTable = () => { if (validTable) insert({ kind: "table", rows: Number(rows), cols: Number(cols) }); };
  const confirm = kind === "table" ? insertTable : kind === "link" ? insertLink
    : kind === "code" ? () => insert({ kind: "code", language })
      : kind === "callout" ? () => insert({ kind: "callout", calloutType, title }) : null;

  const picking = kind === "object";
  const body = (() => {
    if (!kind) return (
      <div className="grid gap-4 sm:grid-cols-2">
        {(["object", "block", "resource"] as const).filter(group => kindOptions.some(item => item.group === group)).map((group) => (
          <section key={group} className={group === "object" ? "sm:col-span-2" : undefined}>
            <h3 className="mb-1 px-2 text-caption text-muted">{t[group === "object" ? "object.group" : group === "block" ? "insert.blockGroup" : "insert.resourceGroup"]}</h3>
            {kindOptions.filter((option) => option.group === group).map(({ kind: next, label: key, icon: Icon }) => (
              <ItemRow key={next} title={t[key]} leading={<Icon size={15} />} onPrimaryClick={() => choose(next)} />
            ))}
          </section>
        ))}
      </div>
    );

    if (kind === "object") return (
      <ObjectPicker title={t["object.reference"]} input={input} close={onClose}
        onReference={uri => insert({ kind: "object", syntax: referenceSource(uri, display) })} />
    );

    if (kind === "table") return (
      <div className="grid gap-3">
        <TableSizeGrid value={validTable ? { rows: Number(rows), cols: Number(cols) } : null}
          onInsert={(size) => insert({ kind: "table", ...size })} />
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1 text-caption text-secondary">
            {t["insert.tableRows"]}
            <NumericInput value={rows} onChange={setRows} invalid={Boolean(rows) && (Number(rows) < 1 || Number(rows) > 50)} />
          </label>
          <label className="grid gap-1 text-caption text-secondary">
            {t["insert.tableColumns"]}
            <NumericInput value={cols} onChange={setCols} invalid={Boolean(cols) && (Number(cols) < 1 || Number(cols) > 20)} />
          </label>
        </div>
      </div>
    );

    if (kind === "code") return <SelectButton className="w-full" value={language} onChange={setLanguage}
      ariaLabel={t["blockCode.language"]} keyboard options={COMMON_CODE_LANGUAGES.map((value) => ({
        value, label: value === "text" ? t["blockCode.plainText"] : value,
      }))} />;

    if (kind === "callout") return (
      <div className="grid gap-3">
        <SelectButton className="w-full" value={calloutType} onChange={setCalloutType} keyboard
          ariaLabel={t["insert.calloutType"]} options={CALLOUT_TYPES.map((value) => {
            const Icon = calloutIcon(value);
            return { value, label: CALLOUT_DEFAULT_TITLES[value], icon: <Icon size={14} /> };
          })} />
        <Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t["insert.calloutTitle"]}
          aria-label={t["insert.calloutTitle"]} />
      </div>
    );
    if (kind === "link") {
      return (
        <div className="flex flex-col gap-3">
          <Input
            autoFocus
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={t["insert.urlPlaceholder"]}
            spellCheck={false}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                insertLink();
              }
            }}
          />
          <Input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={t["insert.labelPlaceholder"]}
            spellCheck={false}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                insertLink();
              }
            }}
          />
          {url.trim() && !normalizedUrl && (
            <p className="text-caption text-muted">{t["insert.invalidUrl"]}</p>
          )}
        </div>
      );
    }

    return null;
  })();

  return (
    <Modal
      open
      onClose={onClose}
      title={t[selectedOption?.label ?? "insert.title"]}
      icon={picking ? selectedOption?.icon : Plus}
      size={picking || !kind ? "lg" : "md"}
      width={picking ? RECEIVER_WIDTH : !kind ? "680px" : undefined}
      initialFocusRef={picking ? input : undefined}
      headerTabs={picking && (
        <SegmentedToggle value={display}
          className="max-sm:[&_svg]:hidden max-sm:[&_button]:px-1"
          onChange={next => {
            setDisplay(next);
            input.current?.focus();
          }}
          options={displays.map(value => ({
            value, label: t[`object.${value}`], icon: displayIcons[value],
          }))} />
      )}
      footer={picking ? (
        <ReceiverKeys confirmLabel={t["insert.confirm"]} />
      ) : (
        <>
          {confirm && (
            <Button variant="primary" size="sm" onClick={confirm}
              disabled={(kind === "link" && !normalizedUrl) || (kind === "table" && !validTable)}>
              {t["insert.confirm"]}
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={onClose}>
            {t["insert.cancel"]}
          </Button>
        </>
      )}
    >
      {body}
    </Modal>
  );
}
