import { useCallback, useEffect, useState } from "react";
import { arrayMove } from "@dnd-kit/sortable";
import {
  FolderOpen,
  KeyRound,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  ShieldCheck,
  ShieldOff,
  Trash2,
} from "lucide-react";
import { useT } from "../../i18n";
import { formatFileSize } from "../../lib/format";
import { isSameOrInsidePath, normalizePath, pathLeafName } from "../../lib/paths";
import { useToast } from "../../lib/toast";
import { useSettings } from "../../lib/settings";
import { useVaultLock } from "../../lib/vaultLock";
import { persistVaultEntries, readVaultEntriesCache, writeVaultEntriesCache } from "../../lib/vaults";
import { CollectionIcon } from "../../lib/collectionIcons";
import { useVaultIconPicker } from "../../lib/useIconPicker";
import Badge from "../Badge";
import Button from "../Button";
import ConfirmDialog from "../ConfirmDialog";
import type { MenuItem } from "../ContextMenu";
import EmptyState from "../EmptyState";
import Input from "../Input";
import ItemRow from "../ItemRow";
import Modal from "../Modal";
import RenameModal from "../RenameModal";
import { SkeletonRows } from "../Skeleton";
import SortableList from "../SortableList";
import { type VaultEntry } from "../../types";
import VaultPrivacyModal, { type VaultPrivacyMode } from "../vault/VaultPrivacyModal";
import { Select, SettingRow, Slider, TextField } from "./controls";
import AttachmentCleanupModal from "./AttachmentCleanupModal";
import type { AttachmentTrashResult } from "../../shared/models";

interface Props {
  onSaved: () => void;
}

const MENU_SEPARATOR: MenuItem = { label: "", separator: true };

// Same reason as the vault list cache: this page unmounts on category
// switches, and these two keys are outside the settings registry.
let extrasCache: { defaultNotesDir: string; imagePathStyle: string } | null = null;

function trimVaultPath(path: string): string {
  return path.trim().replace(/[\\/]+$/, "");
}

function parseVaults(raw: string | null): VaultEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as VaultEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function VaultsSection({ onSaved }: Props) {
  const { t } = useT();
  const showToast = useToast();
  const { values, set } = useSettings();
  const vaultLock = useVaultLock();
  const vaultIcons = useVaultIconPicker();
  const [vaults, setVaultsState] = useState<VaultEntry[]>(() => readVaultEntriesCache() ?? []);
  const [loaded, setLoaded] = useState(() => readVaultEntriesCache() !== null);
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPath, setNewPath] = useState("");
  const [addError, setAddError] = useState("");
  const [adding, setAdding] = useState(false);
  const [removingVault, setRemovingVault] = useState<VaultEntry | null>(null);
  const [renameTarget, setRenameTarget] = useState<VaultEntry | null>(null);
  const [privacyTarget, setPrivacyTarget] = useState<{ vault: VaultEntry; mode: VaultPrivacyMode } | null>(null);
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
    setNewName("");
    setNewPath("");
    setAddError("");
  };

  const closeAdd = () => {
    setAddOpen(false);
    resetAddForm();
  };

  const handleAddVault = async () => {
    if (!loaded || adding) return;
    const name = newName.trim();
    const normalizedPath = trimVaultPath(newPath);
    if (!name || !normalizedPath) return;
    if (vaults.some((v) => normalizePath(v.path) === normalizePath(normalizedPath))) {
      setAddError(t["settings.vaultExists"]);
      return;
    }
    if (values.growth_diary_vault && isSameOrInsidePath(values.growth_diary_vault, normalizedPath)) {
      setAddError(t["settings.vaultConflictsDiary"]);
      return;
    }
    setAddError("");
    setAdding(true);
    try {
      await saveVaults([...vaults, { name, path: normalizedPath }]);
      closeAdd();
    } catch {
      showToast(t["settings.vaultAddFailed"], "error");
    } finally {
      setAdding(false);
    }
  };

  const handleRenameVault = async (vault: VaultEntry, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const next = vaults.map((entry) =>
      normalizePath(entry.path) === normalizePath(vault.path) ? { ...entry, name: trimmed } : entry,
    );
    try {
      await saveVaults(next);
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
    if (vaultLock.isPrivate(removed.path)) void vaultLock.lock(removed.path);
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

  const handleSelectDir = async () => {
    const dir = await window.desktop.selectDirectory();
    if (!dir) return;
    setNewPath(dir);
    setNewName((prev) => (prev.trim() ? prev : pathLeafName(dir)));
    setAddError("");
  };

  const startPrivacy = (vault: VaultEntry, mode: VaultPrivacyMode) => {
    // Decrypting or rekeying needs the DEK, which only exists while unlocked.
    if (mode !== "makePrivate" && vaultLock.isLocked(vault.path)) {
      vaultLock.requestUnlock(vault.path, () => setPrivacyTarget({ vault, mode }), vault.name);
    } else {
      setPrivacyTarget({ vault, mode });
    }
  };

  const handlePrivacyDone = () => {
    const mode = privacyTarget?.mode;
    if (mode === "makePrivate") showToast(t["private.makePrivateDone"]);
    else if (mode === "makePublic") showToast(t["private.makePublicDone"]);
    else if (mode === "changePassword") showToast(t["private.changePasswordDone"]);
    onSaved();
    window.dispatchEvent(new CustomEvent("vaults-changed"));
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
      {vaultIcons.picker}
      {!loaded && <SkeletonRows count={2} />}
      {loaded && (
        <div className="rounded-control border border-line/50 bg-surface p-1">
          <div className="flex items-center justify-between gap-3 px-2 py-1">
            <span className="text-caption text-muted tabular-nums">
              {t["settings.vaultCount"].replace("{count}", String(vaults.length))}
            </span>
            <Button variant="ghost" size="xs" onClick={() => setAddOpen(true)}>
              <Plus size={14} />
              {t["settings.addVault"]}
            </Button>
          </div>

          {vaults.length === 0 ? (
            <EmptyState size="card" text={t["settings.noVaults"]} />
          ) : (
            <SortableList
              items={vaults}
              itemId={(vault) => vault.path}
              onReorder={(from, to) => { void handleReorder(from, to); }}
              renderItem={(vault) => {
                const isPrivate = vaultLock.isPrivate(vault.path);
                const locked = isPrivate && vaultLock.isLocked(vault.path);
                const menuItems: MenuItem[] = [
                  vaultIcons.itemFor(vault),
                  {
                    label: t["menu.rename"],
                    icon: <Pencil size={14} />,
                    onClick: () => setRenameTarget(vault),
                  },
                  {
                    label: t["menu.showInExplorer"],
                    icon: <FolderOpen size={14} />,
                    onClick: () => { void window.desktop.showItemInFolder(vault.path); },
                  },
                  MENU_SEPARATOR,
                ];
                if (isPrivate) {
                  menuItems.push(
                    {
                      label: t["private.changePassword"],
                      icon: <KeyRound size={14} />,
                      onClick: () => startPrivacy(vault, "changePassword"),
                    },
                    {
                      label: t["private.makePublic"],
                      icon: <ShieldOff size={14} />,
                      onClick: () => startPrivacy(vault, "makePublic"),
                    },
                  );
                } else {
                  menuItems.push({
                    label: t["private.makePrivate"],
                    icon: <ShieldCheck size={14} />,
                    onClick: () => startPrivacy(vault, "makePrivate"),
                  });
                }
                menuItems.push(
                  MENU_SEPARATOR,
                  {
                    label: t["settings.removeVault"],
                    icon: <Trash2 size={14} />,
                    danger: true,
                    onClick: () => setRemovingVault(vault),
                  },
                );
                return (
                  <ItemRow
                    leading={<CollectionIcon icon={vaultIcons.iconFor(vault)} className="shrink-0 text-muted" />}
                    title={
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="min-w-0 truncate font-medium text-primary">{vault.name}</span>
                        <span className="min-w-0 flex-1 truncate text-caption text-muted">{vault.path}</span>
                      </span>
                    }
                    trailing={isPrivate ? (
                      <Badge
                        variant="outline"
                        className="flex-shrink-0 gap-1"
                        title={locked ? t["private.locked"] : undefined}
                      >
                        {locked ? <Lock size={10} /> : <LockOpen size={10} />}
                        {t["private.lockedBadge"]}
                      </Badge>
                    ) : undefined}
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
        </div>
      )}
      <p className="px-1 pt-2 text-caption text-faint">{t["settings.diarySettingsHint"]}</p>

      <Modal
        open={addOpen}
        onClose={closeAdd}
        title={t["settings.addVault"]}
        icon={Plus}
        size="md"
        scrollFade={false}
        closeOnBackdrop={!adding}
        closeOnEscape={!adding}
        footer={
          <>
            <Button variant="secondary" size="sm" disabled={adding} onClick={closeAdd}>
              {t["resources.cancel"]}
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={adding || !newName.trim() || !trimVaultPath(newPath)}
              onClick={() => { void handleAddVault(); }}
            >
              {t["settings.addVault"]}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <label className="block space-y-1">
            <span className="block text-caption text-muted">{t["settings.vaultName"]}</span>
            <Input
              value={newName}
              onChange={(e) => { setNewName(e.target.value); setAddError(""); }}
              placeholder={t["settings.vaultNamePlaceholder"]}
              autoFocus
              className="w-full"
            />
          </label>
          <label className="block space-y-1">
            <span className="block text-caption text-muted">{t["settings.vaultPath"]}</span>
            <div className="flex gap-2">
              <Input
                value={newPath}
                onChange={(e) => { setNewPath(e.target.value); setAddError(""); }}
                placeholder={t["settings.vaultPathPlaceholder"]}
                className="flex-1"
              />
              <Button
                variant="ghost"
                size="icon-sm"
                title={t["settings.selectFolder"]}
                aria-label={t["settings.selectFolder"]}
                onClick={() => { void handleSelectDir(); }}
              >
                <FolderOpen size={16} />
              </Button>
            </div>
          </label>
          {addError && <p className="text-caption text-danger">{addError}</p>}
        </div>
      </Modal>

      <RenameModal
        open={renameTarget !== null}
        initialValue={renameTarget?.name ?? ""}
        title={t["menu.rename"]}
        icon={Pencil}
        placeholder={t["settings.vaultNamePlaceholder"]}
        onSubmit={async (name) => {
          if (renameTarget) await handleRenameVault(renameTarget, name);
        }}
        onClose={() => setRenameTarget(null)}
      />

      <div className="mt-4 space-y-3">
        <SettingRow label={t["private.lockAfter"]} description={t["private.lockAfterDesc"]}>
          <Slider
            value={values.private_lock_minutes}
            min={1}
            max={120}
            step={1}
            format={(v) => t["private.minutes"].replace("{count}", String(v))}
            onChange={(v) => set("private_lock_minutes", v)}
          />
        </SettingRow>

        <SettingRow label={t["settings.defaultNotesDir"]} description={t["settings.defaultNotesDirDesc"]}>
          <div className="w-52">
            <TextField
              value={defaultNotesDir}
              onCommit={commitDefaultNotesDir}
              placeholder={t["settings.defaultNotesDirPlaceholder"]}
            />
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

        <SettingRow label={t["settings.attachmentsDir"]} description={t["settings.attachmentsDirDesc"]}>
          <div className="w-52">
            <TextField
              value={values.attachments_dir}
              onCommit={(v) => set("attachments_dir", v.trim() || "attachments")}
              placeholder={t["settings.attachmentsDirPlaceholder"]}
              mono
            />
          </div>
        </SettingRow>

        <SettingRow
          label={t["settings.attachmentCleanup"]}
          description={t["settings.attachmentCleanupDesc"]}
        >
          <Button variant="secondary" size="sm" onClick={() => setCleanupOpen(true)}>
            {t["settings.attachmentCleanupAction"]}
          </Button>
        </SettingRow>

        <SettingRow label={t["settings.canvasDir"]} description={t["settings.canvasDirDesc"]}>
          <div className="w-52">
            <TextField
              value={values.canvas_dir}
              onCommit={(v) => set("canvas_dir", v.trim() || "canvases")}
              placeholder={t["settings.canvasDirPlaceholder"]}
              mono
            />
          </div>
        </SettingRow>
      </div>

      <VaultPrivacyModal
        open={privacyTarget !== null}
        mode={privacyTarget?.mode ?? "makePrivate"}
        vaultName={privacyTarget?.vault.name ?? ""}
        vaultPath={privacyTarget?.vault.path ?? ""}
        onClose={() => setPrivacyTarget(null)}
        onDone={handlePrivacyDone}
      />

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
