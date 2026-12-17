import { whiteboardsRoot } from "../../lib/api";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Plus } from "lucide-react";
import { useT } from "../../i18n";
import { normalizeTargetUrl } from "../../lib/canvas/targets";
import Button from "../Button";
import DashedCard from "../DashedCard";
import Input from "../Input";
import ItemRow from "../ItemRow";
import Modal from "../Modal";
import SearchInput from "../SearchInput";
import SelectButton from "../SelectButton";
import NumericInput from "../NumericInput";
import TideLoader from "../TideLoader";
import { serializeEmbedSpec } from "../embeds/model";
import { insertTypes, type InsertContent, type InsertDialogKind, type InsertKind } from "./insertContent";
import { COMMON_CODE_LANGUAGES } from "./codeLanguages";
import { CALLOUT_DEFAULT_TITLES, CALLOUT_TYPES } from "./callouts";
import { calloutIcon } from "./calloutIcons";

const EMPTY_HEIGHT = "min-h-32";
const EMPTY_BODY = `flex ${EMPTY_HEIGHT} w-full flex-col items-center justify-center gap-2 px-4 py-6 text-center text-caption`;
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
                    className={`!h-auto !w-full aspect-square ${selected ? "theme-active theme-hover-accent" : ""}`}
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
  /** Diary stores have no note index or canvas folder; hide those targets. */
  isDiary?: boolean;
  initialKind?: InsertDialogKind;
  allowCallout?: boolean;
  onInsert: (content: InsertContent) => void;
  onChooseImmediate?: (kind: "image" | "math") => void;
  onClose: () => void;
}

interface Item {
  key: string;
  target: string;
  title: string;
  hint: string;
}

function vaultRelative(filePath: string, vaultPath: string): string {
  const norm = (p: string) => p.replace(/\\/g, "/").replace(/\/+$/, "");
  const file = norm(filePath);
  const vault = norm(vaultPath);
  if (file.toLowerCase().startsWith(vault.toLowerCase() + "/")) {
    return file.slice(vault.length + 1);
  }
  return file;
}

export default function InsertModal({
  vaultPath,
  isDiary = false,
  allowCallout = true,
  initialKind,
  onInsert,
  onChooseImmediate,
  onClose,
}: Props) {
  const { t } = useT();
  const kindOptions = insertTypes(isDiary, allowCallout, vaultPath === undefined);
  const [kind, setKind] = useState<InsertDialogKind | null>(
    kindOptions.some((option) => option.kind === initialKind) ? initialKind ?? null : null,
  );
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<Item[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [rows, setRows] = useState("3");
  const [cols, setCols] = useState("3");
  const [language, setLanguage] = useState("text");
  const [calloutType, setCalloutType] = useState("note");
  const [title, setTitle] = useState("");
  const validTable = Number(rows) >= 1 && Number(rows) <= 50 && Number(cols) >= 1 && Number(cols) <= 20;

  useEffect(() => {
    setQuery("");
  }, [kind]);

  useEffect(() => {
    if (vaultPath === undefined || (kind !== "canvas" && kind !== "note" && kind !== "pdf")) return;
    const root = kind === "canvas" ? whiteboardsRoot : vaultPath;
    let cancelled = false;
    setItems(null);
    setFailed(false);
    const load = async (): Promise<Item[]> => {
      if (kind === "pdf") {
        // PDFs live in their own repo; the embed target is the repo-relative path.
        const rows = await window.desktop.listPdfs();
        return rows.map((doc) => ({
          key: `${doc.repoPath}|${doc.relPath}`,
          target: doc.relPath,
          title: doc.title,
          hint: doc.relPath,
        }));
      }
      const rows = kind === "canvas"
        ? await window.desktop.listCanvases(root)
        : await window.desktop.getNoteList(root);
      return rows.map((item) => {
        const rel = vaultRelative(item.path, root);
        return { key: item.path, target: rel, title: item.title, hint: rel };
      });
    };
    void load()
      .then((next) => {
        if (!cancelled) setItems(next);
      })
      .catch(() => {
        if (!cancelled) {
          setItems([]);
          setFailed(true);
        }
      });
    return () => { cancelled = true; };
  }, [kind, vaultPath]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!items) return null;
    if (!q) return items;
    return items.filter((item) =>
      item.title.toLowerCase().includes(q) || item.hint.toLowerCase().includes(q));
  }, [items, query]);

  const insert = (content: InsertContent) => {
    onInsert(content);
    onClose();
  };
  const insertEmbed = (syntax: string) => insert({ kind: "embed", syntax });

  const choose = (next: InsertKind) => {
    if (next === "image" || next === "math") { onChooseImmediate?.(next); return; }
    setItems(null);
    setFailed(false);
    setQuery("");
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

  const body = (() => {
    if (!kind) return (
      <div className="grid gap-4 sm:grid-cols-2">
        {(["block", "resource"] as const).map((group) => (
          <section key={group}>
            <h3 className="mb-1 px-2 text-caption text-muted">{t[group === "block" ? "insert.blockGroup" : "insert.resourceGroup"]}</h3>
            {kindOptions.filter((option) => option.group === group).map(({ kind: next, label: key, icon: Icon }) => (
              <ItemRow key={next} title={t[key]} leading={<Icon size={15} />} onPrimaryClick={() => choose(next)} />
            ))}
          </section>
        ))}
      </div>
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

    if (kind !== "canvas" && kind !== "note" && kind !== "pdf") return null;
    return (
      <div className="flex flex-col gap-3">
        <SearchInput value={query} onChange={setQuery} placeholder={t["insert.search"]} />
        {!filtered ? (
          <div className={`flex ${EMPTY_HEIGHT} items-center justify-center rounded-control border border-line/50 bg-elevated/40 py-8 text-muted`}>
            <TideLoader scene="dialog" />
          </div>
        ) : filtered.length === 0 ? (
          <DashedCard className={`${EMPTY_BODY} text-faint`}>
            {failed ? t["insert.loadFailed"] : t["insert.empty"]}
          </DashedCard>
        ) : (
          <div className="max-h-72 overflow-y-auto rounded-control border border-line/50 bg-elevated/40 p-1">
            {filtered.map((item) => (
              <ItemRow
                key={item.key}
                tooltip={item.hint}
                onPrimaryClick={() => {
                  insertEmbed(`![[${serializeEmbedSpec({ kind, target: item.target, size: null })}]]`);
                }}
                title={item.title}
                meta={
                  <span className="min-w-0 max-w-[45%] truncate text-caption text-faint">
                    {item.hint}
                  </span>
                }
              />
            ))}
          </div>
        )}
      </div>
    );
  })();

  return (
    <Modal
      open
      onClose={onClose}
      title={t[kindOptions.find((option) => option.kind === kind)?.label ?? "insert.title"]}
      icon={Plus}
      size="md"
      footer={(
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
