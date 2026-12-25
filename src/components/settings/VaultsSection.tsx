import { menuSeparator } from "../../lib/menuGroups";
import { Breakdown, DataDirectory, StorageOverview, useStorageUsage } from "./StorageOverview";
import { useGallerySettings } from "./GallerySettings";
import { PdfDirectory, PdfPreferences } from "./PdfSection";
import DiarySection from "./DiarySection";
import CollectionIconPicker from "../CollectionIconPicker";
import { useCallback, useEffect, useMemo, useState } from "react";
import { arrayMove } from "@dnd-kit/sortable";
import {
  FolderOpen,
  Pencil,
  Plus,
  FolderMinus,
} from "lucide-react";
import { useT } from "../../i18n";
import { formatFileSize } from "../../lib/format";
import { normalizePath } from "../../lib/paths";
import { useToast } from "../../lib/toast";
import { useSettings } from "../../lib/settings";
import { persistVaultEntries, readVaultEntriesCache, writeVaultEntriesCache } from "../../lib/vaults";
import { CollectionIcon } from "../../lib/collectionIcons";
import { useVaultIconPicker } from "../../lib/useIconPicker";
import Button from "../Button";
import SectionAddButton from "../SectionAddButton";
import ConfirmDialog from "../ConfirmDialog";
import type { MenuItem } from "../ContextMenu";
import EmptyState from "../EmptyState";
import Input from "../Input";
import ItemRow from "../ItemRow";
import Modal from "../Modal";
import { SkeletonRows } from "../Skeleton";
import SortableList from "../SortableList";
import { type VaultEntry } from "../../types";
import { SectionHeader, Select, SettingBlock, SettingRow, Slider, TextField } from "./controls";
import AttachmentCleanupModal from "./AttachmentCleanupModal";
import type { AttachmentTrashResult } from "../../shared/models";

interface Props {
  visible: boolean;
  onSaved: () => void;
}


// Same reason as the vault list cache: this page unmounts on category
// switches, and these two keys are outside the settings registry.
let extrasCache: { defaultNotesDir: string; imagePathStyle: string } | null = null;

function parseVaults(raw: string | null): VaultEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as VaultEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function VaultsSection({ onSaved, visible }: Props) {
  const { t } = useT();
  const showToast = useToast();
  const { values, set } = useSettings();
  const vaultIcons = useVaultIconPicker();
  const [vaults, setVaultsState] = useState<VaultEntry[]>(() => readVaultEntriesCache() ?? []);
  const [loaded, setLoaded] = useState(() => readVaultEntriesCache() !== null);
  const [addOpen, setAddOpen] = useState(false);
  const gallery = useGallerySettings(visible);
  const meter = useStorageUsage(visible);
  const libraries = useMemo(() => new Map(meter.usage?.libraries.map(row => [normalizePath(row.path), row])), [meter.usage]);
  const registered = useMemo(() => new Map(vaults.map(v => [normalizePath(v.path), v.name])), [vaults]);
  const available = [...libraries.values()].filter(row => row.eligible && !registered.has(normalizePath(row.path)))
    .sort((a,b) => a.directory.localeCompare(b.directory));
  const [mode, setMode] = useState<"new" | "register" | "copy">();
  const [newName, setNewName] = useState("");
  const [addError, setAddError] = useState("");
  const [adding, setAdding] = useState(false);
  const [removingVault, setRemovingVault] = useState<VaultEntry | null>(null);
  const [renameTarget, setRenameTarget] = useState<VaultEntry | null>(null);
  const [picking, setPicking] = useState(false);
  const editingUsage = renameTarget && libraries.get(normalizePath(renameTarget.path));
  const [defaultNotesDir, setDefaultNotesDir] = useState(() => extrasCache?.defaultNotesDir ?? "");
  const [imagePathStyle, setImagePathStyle] = useState(() => extrasCache?.imagePathStyle ?? "note");
  const [cleanupOpen, setCleanupOpen] = useState(false);

  // Every list write also refreshes the shared cache so a remount paints the
  // known list immediately instead of flashing the skeleton.
  const setVaults = useCallback((next: VaultEntry[]) => {
    writeVaultEntriesCache(next);
    setVaultsState(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const rawVaults = await window.desktop.getSetting("vault_paths");
      if (cancelled) return;
      setVaults(parseVaults(rawVaults));
      const notesDir = (await window.desktop.getSetting("default_notes_dir")) ?? "";
      const style = (await window.desktop.getSetting("image_path_style")) || "note";
      if (cancelled) return;
      extrasCache = { defaultNotesDir: notesDir, imagePathStyle: style };
      setDefaultNotesDir(notesDir);
      setImagePathStyle(style);
    })()
      .catch(() => { /* keep the cached values; the next mount retries */ })
      .finally(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
  }, [setVaults]);

  // The sidebar can change a vault's name; re-read so saving here never writes
  // back a stale list.
  useEffect(() => {
    const reload = () => {
      void (async () => {
        try {
          const raw = await window.desktop.getSetting("vault_paths");
          if (!raw) {
            setVaults([]);
            return;
          }
          const parsed = JSON.parse(raw) as VaultEntry[];
          setVaults(Array.isArray(parsed) ? parsed : []);
        } catch { /* keep the last good list */ }
      })();
    };
    window.addEventListener("vaults-changed", reload);
    return () => window.removeEventListener("vaults-changed", reload);
  }, [setVaults]);

  const persistVaults = useCallback(async (updated: VaultEntry[]) => {
    await persistVaultEntries(updated);
    onSaved();
  }, [onSaved]);

  const saveVaults = useCallback(async (updated: VaultEntry[]) => {
    await persistVaults(updated);
    setVaults(updated);
  }, [persistVaults]);

  // Drag drops must show the new slot immediately; persist in the background
  // and roll back if the write fails.
  const handleReorder = async (from: number, to: number) => {
    const previous = vaults;
    const next = arrayMove(vaults, from, to);
    setVaults(next);
    try {
      await persistVaults(next);
    } catch {
      setVaults(previous);
      showToast(t["common.saveFailed"], "error");
    }
  };

  const resetAddForm = () => {
    setMode(undefined);
    setNewName("");
    setAddError("");
  };

  const closeAdd = () => {
    if (adding) return;
    setAddOpen(false);
    resetAddForm();
  };

  const handleAddVault = async (directory?: string) => {
    if (!loaded || adding || !mode) return;
    const name = directory ?? newName.trim();
    if (!name) return;
    setAdding(true);
    setAddError("");
    try {
      const path = await window.desktop.createManagedVault(name, mode);
      if (!path) return;
      await saveVaults([...vaults, { name, path }]);
      setAddOpen(false);
      resetAddForm();
      void meter.refresh();
    } catch {
      setAddError(t["root.libraryError"]);
      void meter.refresh();
    } finally {
      setAdding(false);
    }
  };

  const handleRenameVault = async (vault: VaultEntry, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const next = vaults.map((entry) =>
      normalizePath(entry.path) === normalizePath(vault.path) ? { ...entry, name: trimmed, icon: vault.icon } : entry,
    );
    try {
      await saveVaults(next);
      setRenameTarget(null);
    } catch {
      showToast(t["settings.vaultRenameFailed"], "error");
    }
  };

  const handleRemoveVault = async (path: string) => {
    const removed = vaults.find((v) => normalizePath(v.path) === normalizePath(path));
    if (!removed) return;
    try {
      await saveVaults(vaults.filter((v) => normalizePath(v.path) !== normalizePath(path)));
    } catch {
      showToast(t["settings.vaultRemoveFailed"], "error");
      throw new Error("REMOVE_VAULT_FAILED");
    }
    // Cleanup is best-effort: the vault is already gone from the list.
    try {
      const last = await window.desktop.getSetting("last_vault_path");
      if (last && normalizePath(last) === normalizePath(removed.path)) {
        await window.desktop.setSetting("last_vault_path", "");
      }
    } catch {
      /* ignore */
    }
  };

  const saveRaw = async (key: string, value: string) => {
    await window.desktop.setSetting(key, value);
    onSaved();
  };

  const commitDefaultNotesDir = (value: string) => {
    setDefaultNotesDir(value);
    extrasCache = { defaultNotesDir: value, imagePathStyle };
    void saveRaw("default_notes_dir", value);
  };

  const commitImagePathStyle = (value: string) => {
    setImagePathStyle(value);
    extrasCache = { defaultNotesDir, imagePathStyle: value };
    void saveRaw("image_path_style", value);
  };

  const handleAttachmentsTrashed = (result: AttachmentTrashResult) => {
    if (result.trashed) void meter.refresh();
    if (result.trashed === 0 && result.failed === 0) {
      showToast(t["attachments.gcEmpty"], "info");
      return;
    }
    if (result.failed > 0) {
      showToast(
        t["attachments.gcPartial"]
          .replace("{count}", String(result.trashed))
          .replace("{failed}", String(result.failed)),
        "error",
      );
      return;
    }
    showToast(
      t["attachments.gcDone"]
        .replace("{count}", String(result.trashed))
        .replace("{size}", formatFileSize(result.freedBytes)),
      "success",
    );
  };

  return (
    <section>
      <StorageOverview {...meter} names={registered} />
      <div className="mt-10 space-y-3">
        <SectionHeader title={t["storage.locations"]} description={t["storage.desc"]} />
        <DataDirectory />
        <div id="settings-pdf" className="scroll-mt-8"><PdfDirectory /></div>
        <div id="settings-diary" className="scroll-mt-8"><DiarySection onSaved={onSaved} /></div>
        {visible && gallery.location}
        <SettingBlock label={t["settings.defaultNotesDir"]} description={t["settings.defaultNotesDirDesc"]}>
          <TextField mono value={defaultNotesDir} onCommit={commitDefaultNotesDir}
            placeholder={t["settings.defaultNotesDirPlaceholder"]} />
        </SettingBlock>
      </div>
      {vaultIcons.picker}
      <div id="settings-notes" className="mt-10 scroll-mt-8">
        <SectionHeader title={t["storage.notes"]} />
        {!loaded && <SkeletonRows count={2} />}
        {loaded && (
          <div className="space-y-3">
            <SettingRow label={t["settings.vaultCount"].replace("{count}", String(vaults.length))}
              description={t["root.vaultsDesc"]}>
              <SectionAddButton label={t["settings.addVault"]} onClick={() => setAddOpen(true)} />
            </SettingRow>
            {vaults.length === 0 ? (
              <EmptyState size="card" text={t["settings.noVaults"]} />
            ) : (
              <SortableList
                items={vaults}
                itemId={(vault) => vault.path}
                onReorder={(from, to) => { void handleReorder(from, to); }}
                renderItem={(vault) => {
                  const info = libraries.get(normalizePath(vault.path));
                  const menuItems: MenuItem[] = [
                    {
                      label: t["storage.edit"],
                      icon: <Pencil size={14} />,
                      onClick: () => setRenameTarget(vault),
                    },
                    vaultIcons.itemFor(vault),
                    {
                      label: t["menu.showInExplorer"],
                      icon: <FolderOpen size={14} />,
                      onClick: () => { void window.desktop.showItemInFolder(vault.path); },
                    },
                    menuSeparator,
                  ];
                  menuItems.push(
                    {
                      label: t["settings.removeVault"],
                      icon: <FolderMinus size={14} />,
                      danger: true,
                      onClick: () => setRemovingVault(vault),
                    },
                  );
                  return (
                    <ItemRow
                      leading={<CollectionIcon icon={vaultIcons.iconFor(vault)} className="shrink-0 text-muted" />}
                      title={vault.name}
                      trailing={info && <span className="flex gap-2 text-caption tabular-nums text-muted">
                        {t["storage.count"].replace("{count}", String(info.notes))}
                        <span className="w-20 text-right">{formatFileSize(info.bytes)}</span>
                      </span>}
                      tooltip={`${vault.name}\n${vault.path}`}
                      onPrimaryClick={() => setRenameTarget(vault)}
                      menuItems={menuItems}
                    />
                  );
                }}
                renderOverlay={(vault) => (
                  <div className="flex items-center gap-2 px-3 py-1.5">
                    <CollectionIcon icon={vaultIcons.iconFor(vault)} className="shrink-0 text-muted" />
                    <span className="min-w-0 truncate text-body text-primary">{vault.name}</span>
                  </div>
                )}
              />
            )}
            {available.length > 0 && <ItemRow title={t["storage.available"].replace("{count}", String(available.length))
              .replace("{size}", formatFileSize(available.reduce((sum, row) => sum + row.bytes, 0)))}
              leading={<FolderOpen size={15} />} onPrimaryClick={() => { setMode("register"); setAddOpen(true); }} />}
          </div>
        )}
      </div>

      <Modal open={addOpen} onClose={closeAdd} title={t["settings.addVault"]} icon={Plus}
        size="md" closeOnBackdrop={!adding} closeOnEscape={!adding}
        footer={<>
          <Button variant="secondary" size="sm" disabled={adding} onClick={mode ? resetAddForm : closeAdd}>
            {mode ? t["storage.back"] : t["common.cancel"]}
          </Button>
          {(mode === "new" || mode === "copy") &&
            <Button size="sm" disabled={adding || !newName.trim()} onClick={() => void handleAddVault()}>
              {mode === "copy" ? t["root.copyLibrary"] : t["storage.new"]}
            </Button>}
        </>}>
        <div className="space-y-3">
          {!mode && (["new", "register", "copy"] as const).map(action => (
            <ItemRow key={action} multiline onPrimaryClick={() => setMode(action)}
              title={<span className="space-y-1">
                <span className="block font-medium">{action === "copy" ? t["root.copyLibrary"] : t[`storage.${action}`]}</span>
                <span className="block text-caption text-muted">{t[`storage.${action}Hint`]}</span>
              </span>} />
          ))}
          {mode === "register" && (
            <SettingBlock label={t["storage.register"]} description={t["storage.registerHint"]}>
              {available.map(row => <ItemRow key={row.path} title={row.directory}
                trailing={<span className="text-caption text-muted">{formatFileSize(row.bytes)}</span>}
                onPrimaryClick={adding ? undefined : () => void handleAddVault(row.directory)} />)}
              {!available.length && (meter.busy ? <SkeletonRows count={2} /> :
                <EmptyState size="card" text={meter.error ? t["storage.error"] : t["storage.none"]} />)}
              <Button variant="ghost" size="xs" disabled={meter.busy || adding} onClick={() => void meter.refresh()}>
                {t["storage.refresh"]}
              </Button>
            </SettingBlock>
          )}
          {(mode === "new" || mode === "copy") &&
            <SettingBlock label={t["storage.folder"]} description={t[`storage.${mode}Hint`]}>
              <Input value={newName} disabled={adding} aria-label={t["storage.folder"]}
                onChange={e => { setNewName(e.target.value); setAddError(""); }}
                onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) void handleAddVault(); }}
                placeholder={t["settings.vaultNamePlaceholder"]} autoFocus className="w-full" />
            </SettingBlock>}
          {addError && <p className="text-caption text-danger">{addError}</p>}
        </div>
      </Modal>

      {renameTarget && <Modal open title={t["storage.edit"]} icon={Pencil} size="md" onClose={() => setRenameTarget(null)}
        footer={<>
          <Button variant="secondary" size="sm" onClick={() => setRenameTarget(null)}>{t["common.cancel"]}</Button>
          <Button size="sm" disabled={!renameTarget.name.trim()} onClick={() => void handleRenameVault(renameTarget, renameTarget.name)}>
            {t["common.save"]}
          </Button>
        </>}>
        <SettingBlock label={t["settings.vaultName"]}>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="icon-sm" title={t["collections.chooseIcon"]}
              aria-label={t["collections.chooseIcon"]} onClick={() => setPicking(true)}>
              <CollectionIcon icon={vaultIcons.iconFor(renameTarget)} />
            </Button>
            <Input autoFocus className="min-w-0 flex-1" value={renameTarget.name} aria-label={t["settings.vaultName"]}
              onChange={e => setRenameTarget({ ...renameTarget, name: e.target.value })}
              onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) void handleRenameVault(renameTarget, renameTarget.name); }} />
          </div>
        </SettingBlock>
        <SettingBlock label={<span className="select-text break-all">{renameTarget.path}</span>}>
          <Button variant="ghost" size="xs" onClick={() => void window.desktop.showItemInFolder(renameTarget.path)}>
            <FolderOpen size={14} />{t["menu.showInExplorer"]}
          </Button>
        </SettingBlock>
        {editingUsage ? <SettingBlock label={formatFileSize(editingUsage.bytes)}>
          <Breakdown bucket={editingUsage} />
        </SettingBlock> : meter.busy ? <SkeletonRows count={2} /> : <EmptyState size="card" text={t["storage.missing"]} />}
      </Modal>}
      <CollectionIconPicker open={picking && !!renameTarget} value={renameTarget ? vaultIcons.iconFor(renameTarget) : undefined}
        onPick={icon => { if (renameTarget) setRenameTarget({ ...renameTarget, icon }); setPicking(false); }}
        onClose={() => setPicking(false)} />

      <div className="mt-10 space-y-3">
        <SectionHeader title={t["storage.prefs"]} />
        <SettingRow label={t["settings.imagePathStyle"]} description={t["settings.imagePathStyleDesc"]}>
          <Select
            value={imagePathStyle}
            options={[
              { value: "note", label: t["settings.imagePathStyleNote"] },
              { value: "vault", label: t["settings.imagePathStyleVault"] },
              { value: "name", label: t["settings.imagePathStyleName"] },
            ]}
            onChange={commitImagePathStyle}
          />
        </SettingRow>
        <PdfPreferences />
        <SettingRow label={t["private.lockAfter"]} description={t["private.lockAfterDesc"]}>
          <Slider value={values.private_lock_minutes} min={1} max={120} step={1}
            format={(v) => t["private.minutes"].replace("{count}", String(v))}
            onChange={(v) => set("private_lock_minutes", v)} />
        </SettingRow>
      </div>

      <div className="mt-10 space-y-3">
        <SectionHeader title={t["storage.maintenance"]} />
        <SettingRow label={t["storage.attachmentsTitle"]} description={meter.usage
          ? t["storage.attachmentSize"].replace("{size}", formatFileSize(meter.usage.attachmentBytes)) : t["root.cleanupHint"]}>
          <Button variant="soft" size="sm" onClick={() => setCleanupOpen(true)}>{t["root.cleanup"]}</Button>
        </SettingRow>
        {visible && gallery.verification}
      </div>

      <AttachmentCleanupModal
        open={cleanupOpen}
        vaults={vaults}
        onClose={() => setCleanupOpen(false)}
        onTrashed={handleAttachmentsTrashed}
      />

      <ConfirmDialog
        open={removingVault !== null}
        message={t["settings.removeVaultConfirm"].replace("{name}", removingVault?.name ?? "")}
        confirmLabel={t["settings.removeVault"]}
        onConfirm={async () => {
          if (removingVault) await handleRemoveVault(removingVault.path);
        }}
        onClose={() => setRemovingVault(null)}
      />
    </section>
  );
}
