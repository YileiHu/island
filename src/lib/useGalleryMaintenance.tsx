import { useEffect, useState } from "react";
import { Copy, FileSearch, Info, RefreshCw, Trash2 } from "lucide-react";
import { useT } from "../i18n";
import { formatFileSize } from "./format";
import { useToast } from "./toast";
import { menuIcon } from "./objectLinks";
import { menuGroups } from "./menuGroups";
import type { GalleryAsset, GalleryTile, GalleryFailure } from "../shared/models";
import type { BatchAction } from "../components/BatchActionBar";
import type { MenuItem } from "../components/MenuRows";
import ConfirmDialog from "../components/ConfirmDialog";
import { ObjectFacts } from "../components/ObjectInfoDialog";
import Button from "../components/Button";
import MaintenanceReport from "../components/MaintenanceReport";
import { DataIssueDetails, IssueHint } from "../components/DataIssueIndicator";
import { FolderPathField, SettingBlock } from "../components/settings/controls";
import CollectionLabel from "../components/CollectionLabel";
import { useLibraryData } from "../components/library/LibraryDataProvider";
import { librarySourceIcon } from "./librarySources";

type Item = Pick<GalleryTile, "id" | "issue" | "title"> & {
  collectionName?: string; collectionColor?: string;
};

export function useGalleryMaintenance(session: string, selection: { exit: () => void; isSelected: (id: string) => boolean; toggle: (id: string) => void }) {
  const { t, lang } = useT();
  const { gallery } = useLibraryData();
  const toast = useToast();
  const [failures, setFailures] = useState<GalleryFailure[]>([]);
  const [busy, setBusy] = useState(false);
  const [forget, setForget] = useState<string[]>([]);
  const [detail, setDetail] = useState<Item>();
  const [original, setOriginal] = useState<GalleryAsset>();
  useEffect(() => {
    if (!detail) return;
    let active = true;
    void window.desktop.galleryMedia(session, { op: "asset", id: detail.id }).then(({ asset }) => {
      if (active) setOriginal(asset);
    }).catch(() => { if (active) toast(t["gallery.operationFailed"], "error"); });
    return () => { active = false; };
  }, [detail, session, toast, t]);
  const asset = original?.id === detail?.id ? original : undefined;

  function finish(ids: string[], completed: string[], unresolved: GalleryFailure[]) {
    if (completed.length === ids.length) selection.exit();
    else for (const id of completed) if (selection.isSelected(id)) selection.toggle(id);
    setFailures(unresolved);
  }

  async function run(op: "repair" | "forget" | "recheck", ids: string[], remaining: GalleryFailure[] = []) {
    if (busy || !ids.length) return;
    setBusy(true);
    try {
      const { completed, unresolved = [] } = await window.desktop.galleryMedia(session, { op, ids });
      if (!completed) return;
      if (remaining.length) {
        if (completed.length && selection.isSelected(ids[0])) selection.toggle(ids[0]);
        setFailures([...remaining, ...unresolved]);
      } else finish(ids, completed, unresolved);
      setDetail(undefined);
      const ok = completed.length === ids.length;
      const message = op === "recheck" ? "gallery.rechecked" : ok ? "gallery.handled" : "gallery.unresolved";
      toast(t[message].replace("{count}", String(completed.length)).replace("{total}", String(ids.length)), ok ? "success" : "error");
    } catch (error) {
      toast(t[String(error).includes("IMPORT_BUSY") ? "gallery.taskBusy" : "gallery.operationFailed"], "error");
    } finally { setBusy(false); }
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
      { label: t["maintenance.details"], icon: menuIcon(Info), onClick: () => { close?.(); setDetail(item); } },
      ...actions([item.id], item.issue === "missing").map(action => ({
        label: action.label, icon: menuIcon(action.icon), danger: action.variant === "ghost-danger",
        onClick: () => { close?.(); action.onClick?.(); },
      })),
    ];
    return menuGroups(leading, items, links);
  }
  const path = asset?.filePath;
  const category = asset?.collection ? gallery.collections.find(item => item.id === asset.collection) : undefined;
  const collectionLabel = category ? { name: category.name, color: category.color }
    : detail?.collectionName ? { name: detail.collectionName, color: detail.collectionColor } : undefined;
  const dialogs = <>
    {!!failures.length && <MaintenanceReport rows={failures.map(row => {
      const id = row.assetId;
      return { ...row, retry: id ? () => {
        void run("recheck", [id], failures.filter(item => item !== row));
      } : undefined, title: row.name, icon: librarySourceIcon("gallery") };
    })} onClose={() => setFailures([])} />}
    {detail?.issue && <DataIssueDetails reason={detail.issue} title={detail.title} icon={librarySourceIcon("gallery")} onClose={() => setDetail(undefined)} busy={busy}
      recheck={() => void run("recheck", [detail.id])} actions={(canReveal(detail) || detail.issue === "missing") && <>
        {canReveal(detail) && <Button variant="secondary" size="sm" disabled={busy} onClick={() => reveal(detail.id)}>{t["menu.showInExplorer"]}</Button>}
        {detail.issue === "missing" && <Button variant="primary" size="sm" disabled={busy}
          onClick={() => void run("repair", [detail.id])}>{t["gallery.repair"]}</Button>}
      </>}>
        <IssueHint reason={detail.issue} hint={t[detail.issue === "missing" ? "gallery.repairHint" : canReveal(detail) ? "gallery.changedHint" : "gallery.accessHint"]}/>
        <SettingBlock label={t["properties.path"]}>
          <FolderPathField placeholder="—" value={path ?? detail.title}
            actions={path && <Button variant="ghost" size="icon-sm" disabled={busy} title={t["properties.copy"]}
              onClick={() => void navigator.clipboard.writeText(path)
                .then(() => toast(t["properties.copied"]))
                .catch(() => toast(t["menu.clipboardFailed"], "error"))}><Copy size={16} /></Button>} />
        </SettingBlock>
        {(asset || detail.collectionName) && <SettingBlock label={t["properties.owner"]}>
          {collectionLabel ? <CollectionLabel collection={collectionLabel}/>
            : <span className="text-body text-tertiary">{t["catalog.outside"]}</span>}
        </SettingBlock>}
        {asset && <ObjectFacts title={t["properties.facts"]} facts={[
          [t["properties.type"], `${asset.format.toUpperCase()} ${t[`gallery.${asset.kind}`]}`],
          [t["gallery.recordedBytes"], formatFileSize(asset.bytes)],
          [t["gallery.currentBytes"], asset.actualBytes !== undefined && asset.actualBytes !== asset.bytes
            ? formatFileSize(asset.actualBytes) : null],
          [t["properties.original"], asset.original !== asset.filename ? asset.original : null],
          [t["gallery.importedAt"], new Date(asset.importedAt).toLocaleString(lang)],
        ]} />}
    </DataIssueDetails>}
    <ConfirmDialog open={forget.length > 0} title={t["gallery.forget"]} confirmLabel={t["gallery.forget"]}
      message={t["gallery.forgetConfirm"].replace("{count}", String(forget.length))}
      onClose={() => setForget([])} onConfirm={() => run("forget", forget)} />
  </>;
  return { busy, finish, dialogs, menu, actions, inspect: setDetail };
}
