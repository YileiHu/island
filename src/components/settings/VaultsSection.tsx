import { menuSeparator } from "../../lib/menuGroups";
import { DataDirectoryRow, StorageOverview, useStorageUsage } from "./StorageOverview";
import { useGallerySettings } from "./GallerySettings";
import LibraryVerification from "./LibraryVerification";
import { PdfSectionSettings } from "./PdfSection";
import DiarySection from "./DiarySection";
import { CollectionIconGrid } from "../CollectionIconPicker";
import { useCallback, useEffect, useMemo, useState } from "react";
import { arrayMove } from "@dnd-kit/sortable";
import {
  ChevronRight,
  FolderOpen,
  Pencil,
  Shapes,
  FolderMinus,
} from "lucide-react";
import { useNewVaultModal } from "../../lib/useNewVaultModal";
import { useT } from "../../i18n";
import { formatFileSize } from "../../lib/format";
import { normalizePath } from "../../lib/paths";
import { useToast } from "../../lib/toast";
import { persistVaultEntries, readVaultEntriesCache, writeVaultEntriesCache } from "../../lib/vaults";
import { CollectionIcon, DEFAULT_VAULT_ICON, findCollectionIcon } from "../../lib/collectionIcons";
import { useVaultIconPicker } from "../../lib/useIconPicker";
import Badge from "../Badge";
import Button from "../Button";
import Collapse from "../Collapse";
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
import { LocationPath, SectionHeader, Select, SettingRow, TextField } from "./controls";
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
  const { t, lang } = useT();
  const showToast = useToast();
  const vaultIcons = useVaultIconPicker();
  const [vaults, setVaultsState] = useState<VaultEntry[]>(() => readVaultEntriesCache() ?? []);
  const [loaded, setLoaded] = useState(() => readVaultEntriesCache() !== null);
  const { openNewVault, newVaultModal } = useNewVaultModal();
  const gallery = useGallerySettings(visible);
  const meter = useStorageUsage(visible);
  const libraries = useMemo(() => new Map(meter.usage?.libraries.map(row => [normalizePath(row.path), row])), [meter.usage]);
  const registered = useMemo(() => new Map(vaults.map(v => [normalizePath(v.path), v.name])), [vaults]);
  const [removingVault, setRemovingVault] = useState<VaultEntry | null>(null);
  const [renameTarget, setRenameTarget] = useState<VaultEntry | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftIcon, setDraftIcon] = useState<string | undefined>();
  const [iconGridOpen, setIconGridOpen] = useState(false);
  const draftIconPreset = findCollectionIcon(draftIcon, DEFAULT_VAULT_ICON);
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

  const openEditVault = (vault: VaultEntry) => {
    setRenameTarget(vault);
    setDraftName(vault.name);
    setDraftIcon(vault.icon);
    setIconGridOpen(false);
  };

  const handleRenameVault = async (vault: VaultEntry, name: string, icon?: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const next = vaults.map((entry) =>
      normalizePath(entry.path) === normalizePath(vault.path) ? { ...entry, name: trimmed, icon } : entry,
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
      <section id="settings-gallery" className="scroll-mt-8 space-y-1">
        <SectionHeader title={t["storage.locations"]} description={t["storage.desc"]} />
        <DataDirectoryRow />
        {visible && gallery.location}
      </section>
      <div className="mt-10"><StorageOverview {...meter} /></div>
      <div id="settings-notes" className="mt-10 scroll-mt-8 space-y-3">
        <SectionHeader title={t["storage.notes"]} count={loaded ? vaults.length : undefined}
          actions={<SectionAddButton label={t["storage.new"]} onClick={openNewVault} />} />
        {!loaded && <SkeletonRows count={2} />}
        {loaded && (
          vaults.length === 0 ? (
            <EmptyState size="card" text={t["settings.noVaults"]} />
          ) : (
              <SortableList
                items={vaults}
                itemId={(vault) => vault.path}
                onReorder={(from, to) => { void handleReorder(from, to); }}
                interactiveChildren
                renderItem={(vault) => {
                  const info = libraries.get(normalizePath(vault.path));
                  const menuItems: MenuItem[] = [
                    {
                      label: t["storage.edit"],
                      icon: <Pencil size={14} />,
                      onClick: () => openEditVault(vault),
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
                      leading={<span className="flex size-8 shrink-0 items-center justify-center rounded-control border border-line text-secondary">
                        <CollectionIcon icon={vaultIcons.iconFor(vault)} size={16} />
                      </span>}
                      title={vault.name}
                      trailing={<span className="flex items-center gap-3 text-caption tabular-nums text-muted">
                        {info && <>
                          <span>{t["storage.count"].replace("{count}", String(info.notes))}</span>
                          <span className="w-20 text-right">{formatFileSize(info.bytes)}</span>
                        </>}
                        <ChevronRight size={14} />
                      </span>}
                      tooltip={`${vault.name}\n${vault.path}`}
                      onPrimaryClick={() => openEditVault(vault)}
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
          )
        )}
        <div className="space-y-2 pt-3">
          <SettingRow
            label={<span className="flex flex-wrap items-center gap-2">
              {t["settings.defaultNotesDir"]}
              <Badge variant="outline">{t["storage.relativeBadge"]}</Badge>
            </span>}
            description={t["settings.defaultNotesDirDesc"]}
          >
            <div className="w-56 max-w-full">
              <TextField mono value={defaultNotesDir} onCommit={commitDefaultNotesDir}
                placeholder={t["settings.defaultNotesDirPlaceholder"]} />
            </div>
          </SettingRow>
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
        </div>
      </div>

      <PdfSectionSettings />

      <div id="settings-diary" className="mt-10 scroll-mt-8"><DiarySection onSaved={onSaved} /></div>
      {vaultIcons.picker}

      {newVaultModal}

      {renameTarget && <Modal open title={t["storage.edit"]} icon={Pencil} size="md" onClose={() => setRenameTarget(null)}
        footer={<>
          <Button variant="secondary" size="sm" onClick={() => setRenameTarget(null)}>{t["common.cancel"]}</Button>
          <Button variant="primary" size="sm" disabled={!draftName.trim()}
            onClick={() => void handleRenameVault(renameTarget, draftName, draftIcon)}>
            {t["common.save"]}
          </Button>
        </>}>
        <label htmlFor="vault-edit-name" className="mb-1.5 block text-caption text-tertiary">{t["settings.vaultName"]}</label>
        <Input id="vault-edit-name" autoFocus className="w-full" value={draftName} aria-label={t["settings.vaultName"]}
          onChange={e => setDraftName(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) void handleRenameVault(renameTarget, draftName, draftIcon);
          }} />

        <div className="mt-5 flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-control border border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--accent-text)]">
            <CollectionIcon icon={draftIcon ?? DEFAULT_VAULT_ICON} size={22} />
          </span>
          <span className="min-w-0 flex-1 truncate text-body text-primary">{draftIconPreset.label[lang]}</span>
          <Button variant="secondary" size="sm" aria-expanded={iconGridOpen}
            onClick={() => setIconGridOpen(!iconGridOpen)}>
            <Shapes size={14} />{t["menu.changeIcon"]}
          </Button>
        </div>
        <Collapse open={iconGridOpen} unmountOnExit>
          <div className="pt-4">
            <CollectionIconGrid value={draftIcon ?? DEFAULT_VAULT_ICON}
              onPick={icon => { setDraftIcon(icon); setIconGridOpen(false); }} />
          </div>
        </Collapse>

        <div className="mt-5">
          <p className="mb-1.5 text-caption text-tertiary">{t["storage.pathLabel"]}</p>
          <div className="flex items-center gap-2">
            <LocationPath value={renameTarget.path} className="min-w-0 flex-1 text-body text-secondary" />
            <Button variant="ghost" size="icon-xs" onClick={() => void window.desktop.showItemInFolder(renameTarget.path)}
              title={t["menu.showInExplorer"]} aria-label={t["menu.showInExplorer"]}>
              <FolderOpen size={14} />
            </Button>
          </div>
        </div>
      </Modal>}

      <div className="mt-10 space-y-3">
        <SectionHeader title={t["storage.maintenance"]} />
        <SettingRow label={t["storage.attachmentsTitle"]} description={meter.usage
          ? t["storage.attachmentSize"].replace("{size}", formatFileSize(meter.usage.attachmentBytes)) : t["root.cleanupHint"]}>
          <Button variant="soft" size="sm" onClick={() => setCleanupOpen(true)}>{t["root.cleanup"]}</Button>
        </SettingRow>
        {visible && <LibraryVerification vaultNames={registered} gallery={gallery} />}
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
