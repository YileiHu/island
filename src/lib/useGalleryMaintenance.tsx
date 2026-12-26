import { useState } from "react";
import { FileSearch, RefreshCw, Trash2 } from "lucide-react";
import { useT } from "../i18n";
import { formatFileSize } from "./format";
import { useObjectActions } from "./useObjectActions";
import { useToast } from "./toast";
import { menuIcon } from "./objectLinks";
import { menuGroups } from "./menuGroups";
import type { GalleryAsset, GalleryTile, GalleryFailure } from "../shared/models";
import type { BatchAction } from "../components/BatchActionBar";
import type { MenuItem } from "../components/MenuRows";
import ConfirmDialog from "../components/ConfirmDialog";
import { ObjectFacts, PropertyPath } from "../components/ObjectInfoDialog";
import Button from "../components/Button";
import Spinner from "../components/Spinner";
import MaintenanceReport from "../components/MaintenanceReport";
import { DataIssueDetails, IssueHint } from "../components/DataIssueIndicator";
import { issueDisplayReason } from "./dataIssues";
import CollectionLabel from "../components/CollectionLabel";
import { useLibraryData } from "../components/library/LibraryDataProvider";
import { librarySourceIcon } from "./librarySources";

type Item = Pick<GalleryTile, "id" | "issue">;

export function useGalleryMaintenance(session: string, selection: { exit: () => void; isSelected: (id: string) => boolean; toggle: (id: string) => void },
  initial?: { galleryId: string; asset: GalleryAsset; issue: GalleryFailure["reason"]; collectionName?: string; collectionColor?: string }) {
  const { t, lang } = useT();
  const { gallery } = useLibraryData();
  const toast = useToast();
  const { openProperties } = useObjectActions();
  const [failures, setFailures] = useState<GalleryFailure[]>([]);
  const [pending, setPending] = useState<"repair" | "forget" | "recheck">();
  const busy = pending !== undefined;
  const [forget, setForget] = useState<string[]>([]);
  const [dismissed, setDismissed] = useState(false);
  const asset = initial?.asset;
  const detail = !dismissed && initial ? { id: initial.asset.id, issue: initial.issue } : undefined;
  const galleryId = initial?.galleryId ?? (gallery.session === session ? gallery.galleryId : undefined);

  function finish(ids: string[], completed: string[], unresolved: GalleryFailure[]) {
    if (completed.length === ids.length) selection.exit();
    else for (const id of completed) if (selection.isSelected(id)) selection.toggle(id);
    setFailures(unresolved);
  }

  async function run(op: "repair" | "forget" | "recheck", ids: string[], remaining: GalleryFailure[] = []) {
    if (busy || !ids.length) return;
    setPending(op);
    try {
      const { completed, unresolved = [] } = await window.desktop.galleryMedia(session, { op, ids });
      if (!completed) return;
      if (remaining.length) {
        if (completed.length && selection.isSelected(ids[0])) selection.toggle(ids[0]);
        setFailures([...remaining, ...unresolved]);
      } else finish(ids, completed, unresolved);
      setDismissed(true);
      const ok = completed.length === ids.length;
      const message = op === "recheck" ? "gallery.rechecked" : ok ? "gallery.handled" : "gallery.unresolved";
      const action = ok && galleryId && ids.length === 1 && op === "repair" ? {
        label: t["properties.open"],
        onClick: () => void openProperties({ ref: { kind: "media", galleryId, assetId: ids[0] } }),
      } : undefined;
      toast(t[message].replace("{count}", String(completed.length)).replace("{total}", String(ids.length)),
        { type: ok ? "success" : "error", action });
    } catch (error) {
      toast(t[String(error).includes("IMPORT_BUSY") ? "gallery.taskBusy" : "gallery.operationFailed"], "error");
    } finally { setPending(undefined); }
  }

  function reveal(id: string) {
    void window.desktop.galleryMedia(session, { op: "reveal", id }).catch(() => toast(t["properties.revealFailed"], "error"));
  }
  const canReveal = (item: Item) => item.issue === "size" || item.issue === "digest" || item.issue === "changed";
  function actions(ids: string[], missing: boolean) {
    const result: BatchAction[] = [
      { key: "recheck", label: t["maintenance.recheck"], icon: RefreshCw, onClick: () => void run("recheck", ids) },
    ];
    if (missing) result.push(
      { key: "repair", label: t["gallery.repair"], icon: FileSearch, onClick: () => void run("repair", ids) },
      { key: "forget", label: t["gallery.forget"], icon: Trash2, variant: "ghost-danger", onClick: () => setForget(ids) },
    );
    return result;
  }
  function menu(item: Item, links: MenuItem[], close?: () => void, leading: MenuItem[] = []) {
    if (!item.issue) return [];
    const items: MenuItem[] = [
      ...actions([item.id], item.issue === "missing").map(action => ({
        label: action.label, icon: menuIcon(action.icon), danger: action.variant === "ghost-danger",
        onClick: () => { close?.(); action.onClick?.(); },
      })),
    ];
    return menuGroups(leading, items, links);
  }
  const path = asset?.filePath;
  const collectionLabel = initial?.collectionName ? { name: initial.collectionName, color: initial.collectionColor } : undefined;
  const dialogs = <>
    {!!failures.length && <MaintenanceReport rows={failures.map(row => {
      const id = row.assetId;
      return { ...row, inspect: !initial && id && galleryId
        ? () => void openProperties({ ref: { kind: "media", galleryId, assetId: id } }) : undefined,
        retry: id ? () => void run("recheck", [id], failures.filter(item => item !== row)) : undefined,
        title: row.name, icon: librarySourceIcon("gallery"),
      };
    })} onClose={() => setFailures([])} />}
    {detail && asset && <DataIssueDetails reason={detail.issue} kind={asset.kind} subject={asset.filename}
      owner={collectionLabel ? <CollectionLabel collection={collectionLabel}/> : t["catalog.outside"]} onClose={() => setDismissed(true)} busy={busy} checking={pending === "recheck"}
      recheck={() => void run("recheck", [detail.id])}
      auxiliary={canReveal(detail) && <Button variant="secondary" size="sm" disabled={busy}
        onClick={() => reveal(detail.id)}>{t["menu.showInExplorer"]}</Button>}
      actions={detail.issue === "missing" && <Button variant="primary" size="sm" disabled={busy}
        onClick={() => void run("repair", [detail.id])}>{pending === "repair" && <Spinner />}{t["gallery.repair"]}</Button>}>
      <IssueHint reason={detail.issue}
        specific={issueDisplayReason(detail.issue) !== detail.issue ? t[`issue.${detail.issue}`] : undefined}
        hint={t[detail.issue === "missing" ? "gallery.repairHint" : canReveal(detail) ? "gallery.changedHint" : "gallery.accessHint"]}>
        {asset.actualBytes != null && asset.actualBytes !== asset.bytes && <div className="flex flex-wrap gap-x-4 gap-y-2 text-control tabular-nums text-primary">
          <span>{t["gallery.recordedBytes"]} · {formatFileSize(asset.bytes)}</span>
          <span>{t["gallery.currentBytes"]} · {formatFileSize(asset.actualBytes)}</span>
        </div>}
      </IssueHint>
      <PropertyPath path={path ?? ""} disabled={busy} label={detail.issue==="missing" ? t["properties.originalPath"] : undefined}/>
      <ObjectFacts title={t["properties.details"]} summary={`${t["gallery.recordedBytes"]} · ${formatFileSize(asset.bytes)}`} facts={[
          [t["properties.type"], `${asset.format.toUpperCase()} ${t[`gallery.${asset.kind}`]}`],
          [t["gallery.recordedBytes"], formatFileSize(asset.bytes)],
          [t["gallery.currentBytes"], asset.actualBytes !== undefined && asset.actualBytes !== asset.bytes
            ? formatFileSize(asset.actualBytes) : null],
          [t["properties.original"], asset.original !== asset.filename ? asset.original : null],
          [t["gallery.importedAt"], new Date(asset.importedAt).toLocaleString(lang)],
        ]} />
    </DataIssueDetails>}
    <ConfirmDialog open={forget.length > 0} title={t["gallery.forget"]} confirmLabel={t["gallery.forget"]}
      message={t["gallery.forgetConfirm"].replace("{count}", String(forget.length))}
      onClose={() => setForget([])} onConfirm={() => run("forget", forget)} />
  </>;
  return { busy, finish, dialogs, menu, actions, showing: !!detail || !!failures.length };
}
