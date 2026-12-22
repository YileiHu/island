import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Copy, FolderOpen, RefreshCw } from "lucide-react";
import { useT } from "../../i18n";
import { whiteboardsRoot } from "../../lib/api";
import { formatFileSize } from "../../lib/format";
import { normalizePath } from "../../lib/paths";
import { useToast } from "../../lib/toast";
import type { StorageBucket, StorageGroup, StoragePart, StorageUsage } from "../../shared/models";
import { StorageBar, percentWidth } from "./StorageBar";
import Button from "../Button";
import { ChapterMark } from "../DiamondRule";
import EmptyState from "../EmptyState";
import ItemRow from "../ItemRow";
import { SkeletonRows } from "../Skeleton";
import { SectionHeader, SettingBlock, SettingRow } from "./controls";

const colors: Record<StorageGroup, string> = {
  notes: "var(--accent)",
  pdf: "color-mix(in srgb, var(--accent) 42%, rgb(var(--c-primary)))",
  boards: "color-mix(in srgb, var(--accent) 65%, rgb(var(--c-base)))",
  growth: "color-mix(in srgb, var(--accent-2) 70%, rgb(var(--c-primary)))",
  diary: "color-mix(in srgb, var(--accent-2) 82%, rgb(var(--c-base)))",
  app: "rgb(var(--c-secondary))",
  other: "rgb(var(--c-faint))",
};

export function useStorageUsage(visible: boolean) {
  const [usage, setUsage] = useState<StorageUsage>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(false);
  const version = useRef(0);
  const refresh = useCallback(async (force = true) => {
    const id = ++version.current;
    setBusy(true);
    setError(false);
    try {
      const result = await window.desktop.storageUsage(force);
      if (version.current === id) setUsage(result);
    } catch {
      if (version.current === id) setError(true);
    } finally {
      if (version.current === id) setBusy(false);
    }
  }, []);
  useEffect(() => {
    if (visible) void refresh(false);
    const reset = () => {
      setUsage(undefined);
      if (visible) void refresh(true);
    };
    const imported = () => { if (visible) void refresh(false); };
    window.addEventListener("managed-pdfs-imported", imported);
    const offLock = window.desktop.onVaultLocked(reset);
    const offUnlock = window.desktop.onVaultUnlocked(reset);
    return () => {
      version.current++;
      offLock();
      offUnlock();
      window.removeEventListener("managed-pdfs-imported", imported);
    };
  }, [refresh, visible]);
  return { usage, busy, error, refresh };
}

export function DirectoryActions({ root, compact = false, offline = false }: {
  root?: string; compact?: boolean; offline?: boolean;
}) {
  const { t } = useT();
  const toast = useToast();
  return <>
    <Button variant="ghost" size="icon-sm" disabled={!root} title={t["menu.copy"]} aria-label={t["menu.copy"]}
      onClick={() => root && void navigator.clipboard.writeText(root)
        .then(() => toast(t["blockToolbar.copied"], "success")).catch(() => toast(t["blockCode.copyFailed"], "error"))}>
      <Copy size={15} />
    </Button>
    {!offline && <Button variant={compact ? "ghost" : "soft"} size={compact ? "icon-sm" : "sm"}
      title={compact ? t["root.reveal"] : undefined} aria-label={t["root.reveal"]} disabled={!root}
      onClick={() => root && void window.desktop.showItemInFolder(root).catch(() => toast(t["root.revealFailed"], "error"))}>
      <FolderOpen size={15} />{!compact && t["root.reveal"]}
    </Button>}
  </>;
}

export function BackupGuide({ text }: { text: string }) {
  const { t } = useT();
  const [expanded, setExpanded] = useState(false);
  return <>
    <Button variant="ghost" size="xs" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}{t["storage.backup"]}
    </Button>
    {expanded && <p className="py-2 text-control leading-relaxed text-secondary">{text}</p>}
  </>;
}

export function DataDirectory() {
  const { t } = useT();
  const [root, setRoot] = useState<string>();
  useEffect(() => {
    void window.desktop.getLaunchState().then(state => setRoot(state.dataRoot)).catch(() => setRoot(""));
  }, []);
  return (
    <div>
      <SettingRow label={t["root.title"]} description={
        root === undefined ? null : <span className="select-text break-all">{root || t["root.revealFailed"]}</span>
      }>
        <div className="flex items-center gap-2">
          <DirectoryActions root={root} />
        </div>
      </SettingRow>
      <BackupGuide text={t["storage.guide"]} />
    </div>
  );
}

export function Breakdown({ bucket, color = colors.notes }: { bucket: StorageBucket; color?: string }) {
  const { t } = useT();
  const parts = Object.keys(bucket.parts) as StoragePart[];
  if (!parts.length) return <EmptyState size="card" text={t["storage.noFiles"]} />;
  return (
    <div className="space-y-2">
      {parts.sort((a, b) => bucket.parts[b]! - bucket.parts[a]!).map(part => {
        const bytes = bucket.parts[part]!;
        return (
          <div key={part} className="flex items-center gap-3 text-caption text-secondary">
            <span className="w-28">{t[`storage.${part}`]}</span>
            <StorageBar bytes={bytes} total={bucket.bytes} color={color} />
            <span className="w-20 text-right tabular-nums">{formatFileSize(bytes)}</span>
          </div>
        );
      })}
    </div>
  );
}

function LibraryUsage({ usage, names }: { usage: StorageUsage; names: ReadonlyMap<string, string> }) {
  const { t, lang } = useT();
  const [expanded, setExpanded] = useState(false);
  const total = usage.groups.notes.bytes;
  if (!usage.libraries.length) return null;
  return (
    <div className="space-y-2">
      <Button variant="ghost" size="xs" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        {expanded ? t["storage.hideLibraries"] : t["storage.libraries"]}
      </Button>
      {expanded && [...usage.libraries].sort((a, b) => b.bytes - a.bytes).map(row => {
        const name = names.get(normalizePath(row.path));
        return (
          <div key={row.path} className="space-y-1">
            <div className="flex items-baseline gap-2 tabular-nums">
              <span className="min-w-0 flex-1 truncate text-secondary" data-tooltip={row.path}>
                {name ?? t["storage.unregistered"].replace("{name}", row.directory)}
              </span>
              <span>{t["storage.count"].replace("{count}", row.notes.toLocaleString(lang))}</span>
              <span className="w-20 text-right text-secondary">{formatFileSize(row.bytes)}</span>
            </div>
            <StorageBar bytes={row.bytes} total={total} />
          </div>
        );
      })}
    </div>
  );
}

type OverviewProps = ReturnType<typeof useStorageUsage> & { cleanup: () => void; names: ReadonlyMap<string, string> };

export function StorageOverview({ usage, busy, error, refresh, cleanup, names }: OverviewProps) {
  const { t, lang } = useT();
  const [open, setOpen] = useState<StorageGroup>();
  const [hover, setHover] = useState<StorageGroup>();
  const groups = usage?.groups;
  const keys = groups ? (Object.keys(groups) as StorageGroup[]).sort((a,b) => groups[b].bytes - groups[a].bytes) : [];
  const bytes = keys.reduce((sum, key) => sum + groups![key].bytes, 0);
  const files = keys.reduce((sum, key) => sum + groups![key].files, 0);
  const percent = (size: number) => (bytes ? size / bytes : 0).toLocaleString(lang, { style: "percent", maximumFractionDigits: 1 });
  const count = (n: number) => t["storage.files"].replace("{count}", n.toLocaleString(lang));
  return (
    <section className="mt-10 space-y-3">
      <SectionHeader title={t["storage.usage"]} description={t["storage.scope"]} />
      <SettingBlock label={
        <span className="flex flex-wrap items-center justify-between gap-2">
          {usage && <strong className="text-2xl font-semibold tabular-nums text-primary"
            style={{ fontFamily: "var(--font-display)" }}>{formatFileSize(bytes)}</strong>}
          <span className="flex items-center gap-2 text-caption font-normal text-muted" aria-live="polite">
            {busy ? t["storage.busy"] : usage && t["storage.updated"].replace("{time}", new Date(usage.measuredAt).toLocaleString(lang))}
            <Button variant="ghost" size="icon-sm" title={t["storage.refresh"]} aria-label={t["storage.refresh"]}
              disabled={busy} onClick={() => void refresh()}><RefreshCw size={15} className={busy ? "animate-spin" : ""} /></Button>
          </span>
        </span>
      }>
        {error && <p role="alert" className="text-control text-danger">{t["storage.error"]}</p>}
        {!usage && busy && <SkeletonRows count={4} />}
        {usage && groups && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-caption text-muted">
              <span>{t["storage.publicFiles"].replace("{count}", files.toLocaleString(lang))}</span>
              {usage.free !== null && <span className="ml-auto">{t["storage.disk"].replace("{size}", formatFileSize(usage.free))}</span>}
            </div>
            <div className="flex items-center gap-2 px-0.5" aria-hidden>
              <ChapterMark />
              <div className="min-w-0 flex-1 border-y border-[var(--accent-border)] py-0.5">
                <div className="flex h-2.5 overflow-hidden bg-hover">
                  {keys.filter(key => groups[key].bytes > 0).map((key, index) => (
                    <div key={key} className={`h-full transition-opacity ${hover && key !== hover ? "opacity-40" : ""}`}
                      style={{
                        width: percentWidth(groups[key].bytes, bytes),
                        backgroundColor: colors[key],
                        boxShadow: index ? "inset 1px 0 rgb(var(--c-base) / 0.85)" : undefined,
                      }}
                      onMouseEnter={() => setHover(key)} onMouseLeave={() => setHover(undefined)}
                      data-tooltip={[t[`storage.${key}`], formatFileSize(groups[key].bytes), percent(groups[key].bytes)].join(" · ")} />
                  ))}
                </div>
              </div>
              <ChapterMark />
            </div>
            <div className="text-caption text-muted">
              {usage.diaryLocked && <p>{t["storage.locked"]}</p>}
              {usage.partial && <p className="text-warning">{t["storage.partial"]}</p>}
            </div>
            <div>
              {keys.map(key => {
                const group = groups[key];
                const locked = key === "diary" && usage.diaryLocked;
                const expanded = key === open;
                return (
                  <div key={key}>
                    <ItemRow leading={<span aria-hidden className="mx-1 size-2 shrink-0 rotate-45"
                      style={{ backgroundColor: colors[key] }} />}
                      title={t[`storage.${key}`]} aria-expanded={expanded}
                      onMouseEnter={() => setHover(group.bytes ? key : undefined)} onMouseLeave={() => setHover(undefined)}
                      onFocus={() => setHover(group.bytes ? key : undefined)} onBlur={() => setHover(undefined)}
                      onPrimaryClick={() => setOpen(expanded ? undefined : key)}
                      trailing={<span className="flex max-w-[65%] flex-wrap items-center justify-end gap-x-2 text-caption tabular-nums text-muted">
                        {locked ? t["storage.lockedLabel"] : <>
                          {key !== "diary" && <span>{count(group.files)}</span>}
                          <span className="w-20 text-right text-secondary">{formatFileSize(group.bytes)}</span>
                          <span className="w-14 text-right">{percent(group.bytes)}</span>
                        </>}
                        {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      </span>} />
                    {expanded && <div className="space-y-2 px-6 py-3 text-caption text-muted">
                      {locked ? <p>{t["storage.locked"]}</p> : <Breakdown bucket={group} color={colors[key]} />}
                      {key === "app" && <p>{t["storage.appHint"]}</p>}
                      {key === "notes" && <LibraryUsage usage={usage} names={names} />}
                      {key === "boards" && <Button variant="ghost" size="xs" onClick={() => void window.desktop.showItemInFolder(whiteboardsRoot)}>
                        <FolderOpen size={14} />{t["menu.showInExplorer"]}
                      </Button>}
                    </div>}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </SettingBlock>
      <SettingRow label={t["storage.attachmentsTitle"]} description={usage
        ? t["storage.attachmentSize"].replace("{size}", formatFileSize(usage.attachmentBytes)) : t["root.cleanupHint"]}>
        <Button variant="soft" size="sm" onClick={cleanup}>{t["root.cleanup"]}</Button>
      </SettingRow>
    </section>
  );
}

