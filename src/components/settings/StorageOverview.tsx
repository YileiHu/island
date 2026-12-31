import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Copy, FolderOpen, RefreshCw } from "lucide-react";
import { useT } from "../../i18n";
import { tagColor } from "../../lib/colors";
import { formatFileSize } from "../../lib/format";
import { useToast } from "../../lib/toast";
import type { StorageBucket, StorageGroup, StoragePart, StorageUsage } from "../../shared/models";
import { StorageBar, percentWidth } from "./StorageBar";
import Button from "../Button";
import EmptyState from "../EmptyState";
import ItemRow from "../ItemRow";
import { SkeletonRows } from "../Skeleton";
import Spinner from "../Spinner";
import { LocationRow, SectionHeader } from "./controls";

const colors: Record<StorageGroup, string> = {
  notes: tagColor("blue").bar,
  pdf: tagColor("brick").bar,
  boards: tagColor("teal").bar,
  growth: tagColor("green").bar,
  diary: tagColor("violet").bar,
  app: tagColor("gold").bar,
  other: tagColor("slate").bar,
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
    window.addEventListener("library-files-imported", imported);
    const offLock = window.desktop.onVaultLocked(reset);
    const offUnlock = window.desktop.onVaultUnlocked(reset);
    return () => {
      version.current++;
      offLock();
      offUnlock();
      window.removeEventListener("library-files-imported", imported);
    };
  }, [refresh, visible]);
  return { usage, busy, error, refresh };
}

export function DirectoryActions({ root, offline = false, onOpen, openDisabled }: {
  root?: string; offline?: boolean; onOpen?: () => void; openDisabled?: boolean;
}) {
  const { t } = useT();
  const toast = useToast();
  const openLabel = onOpen ? t["settings.folderOpen"] : t["root.reveal"];
  return <>
    <Button variant="ghost" size="icon-sm" disabled={!root} title={t["menu.copy"]} aria-label={t["menu.copy"]}
      onClick={() => root && void navigator.clipboard.writeText(root)
        .then(() => toast(t["blockToolbar.copied"], "success")).catch(() => toast(t["blockCode.copyFailed"], "error"))}>
      <Copy size={15} />
    </Button>
    {!offline && <Button variant="ghost" size="icon-sm"
      title={openLabel} aria-label={openLabel} disabled={!root || openDisabled}
      onClick={onOpen ?? (() => root && void window.desktop.showItemInFolder(root).catch(() => toast(t["root.revealFailed"], "error")))}>
      <FolderOpen size={15} />
    </Button>}
  </>;
}

function Breakdown({ bucket, color = colors.notes }: { bucket: StorageBucket; color?: string }) {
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

type UsageProps = ReturnType<typeof useStorageUsage>;

function UsageSummary({ usage, busy, error, refresh }: UsageProps) {
  const { t, lang } = useT();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [open, setOpen] = useState<StorageGroup>();
  const [hover, setHover] = useState<StorageGroup>();
  const groups = usage?.groups;
  const keys = groups ? (Object.keys(groups) as StorageGroup[]).sort((a, b) => groups[b].bytes - groups[a].bytes) : [];
  const bytes = keys.reduce((sum, key) => sum + groups![key].bytes, 0);
  const files = keys.reduce((sum, key) => sum + groups![key].files, 0);
  const percent = (size: number) => (bytes ? size / bytes : 0).toLocaleString(lang, { style: "percent", maximumFractionDigits: 1 });
  const count = (n: number) => t["storage.files"].replace("{count}", n.toLocaleString(lang));
  const summary = groups ? keys.filter(key => groups[key].bytes > 0).slice(0, 4)
    .map(key => `${t[`storage.${key}`]} ${percent(groups[key].bytes)}`).join(" · ") : "";

  return (
    <div className="space-y-2.5">
      {error && <p role="alert" className="text-caption text-danger">{t["storage.error"]}</p>}
      {!usage && busy && <SkeletonRows count={2} />}
      {usage && groups && (
        <>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <strong className="text-2xl font-semibold tabular-nums text-primary"
              style={{ fontFamily: "var(--font-display)" }}>{formatFileSize(bytes)}</strong>
            <span className="text-caption text-muted">{t["storage.publicFiles"].replace("{count}", files.toLocaleString(lang))}</span>
            {usage.free !== null && <span className="ml-auto text-caption text-muted">{t["storage.disk"].replace("{size}", formatFileSize(usage.free))}</span>}
          </div>
          <div className="flex h-2 overflow-hidden rounded-pill bg-hover" aria-hidden>
            {keys.filter(key => groups[key].bytes > 0).map(key => (
              <div key={key} className={`h-full transition-opacity ${hover && key !== hover ? "opacity-40" : ""}`}
                style={{ width: percentWidth(groups[key].bytes, bytes), backgroundColor: colors[key] }}
                onMouseEnter={() => setHover(key)} onMouseLeave={() => setHover(undefined)}
                data-tooltip={[t[`storage.${key}`], formatFileSize(groups[key].bytes), percent(groups[key].bytes)].join(" · ")} />
            ))}
          </div>
          {usage.partial && <p className="text-caption text-warning">{t["storage.partial"]}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-muted">
            <span className="min-w-0">{!detailsOpen && summary}</span>
            <Button variant="ghost" size="xs" aria-expanded={detailsOpen} onClick={() => setDetailsOpen(!detailsOpen)}>
              {detailsOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              {detailsOpen ? t["storage.hideDetails"] : t["storage.showDetails"]}
            </Button>
          </div>
          {detailsOpen && (
            <div className="pt-1">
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
                    </div>}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function DataDirectoryRow() {
  const { t } = useT();
  const [root, setRoot] = useState<string>();
  useEffect(() => {
    void window.desktop.getLaunchState().then(state => setRoot(state.dataRoot)).catch(() => setRoot(""));
  }, []);
  return (
    <LocationRow
      label={t["root.title"]}
      path={root || undefined}
      caption={root ? undefined : root === undefined ? t["root.starting"] : t["root.revealFailed"]}
      actions={<DirectoryActions root={root} />}
    />
  );
}

export function StorageOverview({ usage, busy, error, refresh }: UsageProps) {
  const { t, lang } = useT();
  return (
    <section className="space-y-3">
      <SectionHeader title={t["storage.usage"]} actions={(
        <span className="flex items-center gap-1 text-caption text-muted" aria-live="polite">
          {busy ? t["storage.busy"] : usage && t["storage.updated"].replace("{time}", new Date(usage.measuredAt).toLocaleString(lang))}
          <Button variant="ghost" size="icon-xs" title={t["storage.refresh"]} aria-label={t["storage.refresh"]}
            disabled={busy} onClick={() => void refresh()}>{busy ? <Spinner size={14} /> : <RefreshCw size={14} />}</Button>
        </span>
      )} />
      <UsageSummary usage={usage} busy={busy} error={error} refresh={refresh} />
    </section>
  );
}
