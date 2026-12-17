import { useEffect, useMemo, useRef, useId, useState } from "react";
import { BookOpen, FileText, Frame, Link2, Search } from "lucide-react";
import ChipTabs from "../ChipTabs";
import EmptyState from "../EmptyState";
import SearchResultRow from "../SearchResultRow";
import { SkeletonRows } from "../Skeleton";
import { useSearchNavigation } from "../../lib/useSearchNavigation";
import { searchScore, searchTerms } from "../../shared/search";
import { useT } from "../../i18n";
import type { CanvasTarget } from "../../lib/canvas/model";
import { normalizeTargetUrl } from "../../lib/canvas/targets";
import { normalizePath, toRelativePath } from "../../lib/paths";
import { useLibraryData } from "../library/LibraryDataProvider";
import type { CanvasFile, NoteBrief, PdfDocument } from "../../shared/models";
import Button from "../Button";
import SearchInput from "../SearchInput";
import Modal from "../Modal";

type Tab = "note" | "pdf" | "canvas" | "url";

interface Props {
  vaultPath: string;
  currentCanvasPath: string;
  onPick: (target: CanvasTarget) => void;
  onClose: () => void;
}

const TABS: { id: Tab; icon: typeof FileText; labelKey: "canvas.pickNote" | "canvas.pickPdf" | "canvas.pickCanvas" | "canvas.pickUrl" }[] = [
  { id: "note", icon: FileText, labelKey: "canvas.pickNote" },
  { id: "pdf", icon: BookOpen, labelKey: "canvas.pickPdf" },
  { id: "canvas", icon: Frame, labelKey: "canvas.pickCanvas" },
  { id: "url", icon: Link2, labelKey: "canvas.pickUrl" },
];

export default function TargetPickerModal({ vaultPath, currentCanvasPath, onPick, onClose }: Props) {
  const { t } = useT();
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [tab, setTab] = useState<Tab | null>(null);
  const [query, setQuery] = useState("");
  const { vaults } = useLibraryData();
  const [notes, setNotes] = useState<NoteBrief[]>([]);
  const [pdfs, setPdfs] = useState<PdfDocument[]>([]);
  const [canvases, setCanvases] = useState<CanvasFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [url, setUrl] = useState("");
  const [urlError, setUrlError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    void Promise.all([
      Promise.all(vaults.filter(vault => !vault.private)
        .map(vault => window.desktop.getNoteList(vault.path).catch(() => []))).then(rows => rows.flat()),
      window.desktop.listPdfs(),
      window.desktop.listCanvases(vaultPath),
    ])
      .then(([noteRows, pdfRows, canvasRows]) => {
        if (cancelled) return;
        setNotes(noteRows);
        setPdfs(pdfRows);
        setCanvases(canvasRows.filter(
          (file) => normalizePath(file.path) !== normalizePath(currentCanvasPath),
        ));
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentCanvasPath, vaultPath, vaults]);

  const terms = useMemo(() => searchTerms(query), [query]);
  const groups = useMemo(() => {
    if (tab === "url" || failed) return [];
    return TABS.flatMap(({ id, icon, labelKey }) => {
      if (id === "url" || (tab && tab !== id)) return [];
      const matches: { key: string; title: string; detail: string; score: number; target: CanvasTarget }[] = [];
      function add(key: string, title: string, detail: string, target: CanvasTarget) {
        const score = searchScore(terms, title, detail);
        if (score >= 0) matches.push({ key: id + ":" + key, title, detail, score, target });
      }
      if (id === "note") {
        for (const { path, title } of notes) {
          add(path, title, toRelativePath(path, vaultPath), { kind: "note", path, title });
        }
      } else if (id === "pdf") {
        for (const { repoPath, relPath, title } of pdfs) {
          add(repoPath + "|" + relPath, title, relPath, { kind: "pdf", repoPath, relPath, title });
        }
      } else {
        for (const { path, title } of canvases) {
          add(path, title, toRelativePath(path, vaultPath), { kind: "canvas", path, title });
        }
      }
      if (!matches.length) return [];
      matches.sort((a, b) => a.score - b.score);
      return [{ id, icon, labelKey, total: matches.length, rows: tab ? matches : matches.slice(0, 4) }];
    }).sort((a, b) => a.rows[0].score - b.rows[0].score);
  }, [tab, terms, notes, pdfs, canvases, vaultPath, failed]);

  const rows = groups.flatMap(group => group.rows);
  const prefix = listId + "-hit-";
  const { positions, current, activeId, onKeyDown, reset } = useSearchNavigation(
    rows, prefix, TABS.map(item => item.id), tab, choose, row => onPick(row.target),
  );
  function choose(next: Tab | null) {
    setTab(next);
    setUrlError(false);
    reset();
    input.current?.focus();
  }

  const submitUrl = () => {
    const normalized = normalizeTargetUrl(url);
    if (!normalized) {
      setUrlError(true);
      return;
    }
    onPick({ kind: "url", url: normalized });
  };

  const linking = tab === "url";
  return (
    <Modal open onClose={onClose} title={t["canvas.pickTargetTitle"]} width="680px" initialFocusRef={input}
      footer={linking ? (
        <Button variant="primary" size="sm" onClick={submitUrl}>{t["canvas.linkUrl"]}</Button>
      ) : <span className="text-caption text-muted">{t["canvas.pickKeys"]}</span>}
    >
      <div className="flex flex-col gap-3">
        <SearchInput
          ref={input}
          icon={linking ? Link2 : Search}
          value={linking ? url : query}
          spellCheck={false}
          placeholder={linking ? t["canvas.urlPlaceholder"] : t["canvas.pickSearch"]}
          aria-label={linking ? t["canvas.pickUrl"] : t["canvas.pickSearch"]}
          role={linking ? undefined : "combobox"}
          aria-expanded={linking ? undefined : true}
          aria-controls={linking ? undefined : listId}
          aria-activedescendant={activeId}
          aria-invalid={urlError || undefined}
          onChange={text => {
            if (linking) {
              setUrl(text);
              setUrlError(false);
            } else {
              setQuery(text);
              reset();
            }
          }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return;
            if (linking && event.key === "Enter") {
              event.preventDefault();
              submitUrl();
            } else if (!linking || event.key === "Tab") {
              onKeyDown(event);
            }
          }}
        />
        <ChipTabs collapse items={TABS.map(({ id, labelKey }) => ({ key: id, label: t[labelKey] }))}
          value={tab} allLabel={t["growth.activity.all"]} onChange={choose} />
        {linking ? (
          urlError && <p role="alert" className="text-caption text-danger">{t["canvas.urlInvalid"]}</p>
        ) : (
          <div id={listId} role="listbox" aria-label={t["canvas.pickTargetTitle"]} aria-busy={loading}
            className="h-[min(42vh,400px)] overflow-y-auto space-y-3">
            {groups.map(({ id, icon, labelKey, total, rows: items }) => (
              <div key={id} role="group" aria-label={t[labelKey]}>
                <div className="flex items-center justify-between px-2 pb-1 text-caption text-muted">
                  <span>{t[labelKey]}<span className="ml-2 tabular-nums">{total}</span></span>
                  {total > items.length && (
                    <Button variant="ghost" size="xs" onClick={() => choose(id)}>{t["global.more"]}</Button>
                  )}
                </div>
                {items.map(row => (
                  <SearchResultRow key={row.key} id={prefix + positions.get(row.key)} icon={icon}
                    title={row.title} detail={row.detail} terms={terms} active={current?.key === row.key}
                    onSelect={() => onPick(row.target)} />
                ))}
              </div>
            ))}
            {!rows.length && (loading ? <SkeletonRows /> : (
              <EmptyState size="card" icon={<Search size={20} />}
                text={failed ? t["canvas.pickLoadFailed"] : t["canvas.pickEmpty"]} />
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
