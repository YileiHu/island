import { useState } from "react";
import {
  FolderOpen,
  KeyRound,
  Lock,
  LockOpen,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import Badge from "../Badge";
import Button from "../Button";
import ConfirmDialog from "../ConfirmDialog";
import { SkeletonRows } from "../Skeleton";
import VaultPrivacyModal, { type VaultPrivacyMode } from "../vault/VaultPrivacyModal";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { useDiaryVault } from "../../lib/diaryVault";
import { useVaultLock } from "../../lib/vaultLock";
import { pathLeafName } from "../../lib/paths";
import { FolderPathField, SettingBlock } from "./controls";

interface Props {
  onSaved: () => void;
}

export default function DiarySection({ onSaved }: Props) {
  const { t } = useT();
  const showToast = useToast();
  const diary = useDiaryVault();
  const vaultLock = useVaultLock();
  const [busy, setBusy] = useState(false);
  const [privacy, setPrivacy] = useState<{ mode: VaultPrivacyMode; path: string } | null>(null);
  const [pendingPath, setPendingPath] = useState("");
  const [removing, setRemoving] = useState(false);

  const errorText = (code: string): string => {
    switch (code) {
      case "NOT_FOUND":
        return t["settings.diaryErrorNotFound"];
      case "NOT_PRIVATE":
        return t["settings.diaryNotPrivateHint"];
      case "CONFLICTS_NOTE_VAULT":
        return t["settings.diaryErrorNoteVault"];
      case "CONTAINS_NOTE_VAULT":
        return t["settings.diaryErrorContainsVault"];
      case "NESTED_DIARY":
        return t["settings.diaryErrorNested"];
      case "KEY_MISSING":
        return t["settings.diaryErrorKeyMissing"];
      default:
        return t["common.saveFailed"];
    }
  };

  const pickFolder = async () => {
    if (busy) return;
    const dir = await window.desktop.selectDirectory();
    if (!dir) return;
    setBusy(true);
    try {
      const result = await window.desktop.setDiaryVault(dir);
      if (result.ok) {
        showToast(t["settings.diarySaved"], "success");
        onSaved();
        return;
      }
      if (result.code === "NOT_PRIVATE") {
        if (result.looksEncrypted) {
          showToast(t["settings.diaryErrorKeyMissing"], "error");
          return;
        }
        setPendingPath(dir);
        setPrivacy({ mode: "makePrivate", path: dir });
        return;
      }
      showToast(errorText(result.code), "error");
    } catch {
      showToast(t["common.saveFailed"], "error");
    } finally {
      setBusy(false);
    }
  };

  const encryptCurrent = () => {
    if (!diary.vaultPath) return;
    setPrivacy({ mode: "makePrivate", path: diary.vaultPath });
  };

  const changePassword = () => {
    if (!diary.vaultPath) return;
    if (diary.locked) {
      vaultLock.requestUnlock(diary.vaultPath, () => {
        setPrivacy({ mode: "changePassword", path: diary.vaultPath });
      });
      return;
    }
    setPrivacy({ mode: "changePassword", path: diary.vaultPath });
  };

  const unlock = () => {
    if (diary.vaultPath) vaultLock.requestUnlock(diary.vaultPath);
  };

  const handlePrivacyDone = () => {
    const target = privacy?.path;
    if (!target) return;
    const wasPending = Boolean(pendingPath);
    void (async () => {
      try {
        if (wasPending) {
          const result = await window.desktop.setDiaryVault(target);
          if (!result.ok) {
            showToast(errorText(result.code), "error");
            return;
          }
          showToast(t["settings.diarySaved"], "success");
        } else {
          await diary.refresh();
          showToast(t["settings.diaryEncrypted"], "success");
        }
        setPendingPath("");
        onSaved();
      } catch {
        showToast(t["common.saveFailed"], "error");
      }
    })();
  };

  const closePrivacy = () => {
    setPrivacy(null);
    setPendingPath("");
  };

  const removeVault = async () => {
    try {
      const result = await window.desktop.setDiaryVault("");
      if (!result.ok) {
        showToast(errorText(result.code), "error");
        return;
      }
      showToast(t["settings.diaryRemoved"], "success");
      onSaved();
    } catch {
      showToast(t["common.saveFailed"], "error");
    }
  };

  const openFolder = () => {
    if (diary.vaultPath) void window.desktop.showItemInFolder(diary.vaultPath);
  };

  const statusBadge = () => {
    if (diary.keyMissing) {
      return <Badge variant="outline">{t["settings.diaryStatusKeyMissing"]}</Badge>;
    }
    if (diary.notPrivate) {
      return <Badge variant="outline">{t["settings.diaryStatusUnencrypted"]}</Badge>;
    }
    if (diary.vaultMissing) {
      return <Badge variant="outline">{t["settings.diaryStatusMissing"]}</Badge>;
    }
    if (diary.locked) {
      return (
        <Badge variant="outline" className="gap-1">
          <Lock size={10} />
          {t["settings.diaryStatusLocked"]}
        </Badge>
      );
    }
    if (diary.diaryReady) {
      return (
        <Badge variant="outline" className="gap-1">
          <LockOpen size={10} />
          {t["settings.diaryStatusPrivate"]}
        </Badge>
      );
    }
    return undefined;
  };

  return (
    <section>
      {!diary.settingsReady ? (
        <SkeletonRows count={2} />
      ) : (
        <SettingBlock
          label={t["settings.diaryVault"]}
          description={t["settings.diaryVaultDesc"]}
        >
          <FolderPathField
            value={diary.vaultPath}
            placeholder={t["settings.folderNotSelected"]}
            chooseLabel={diary.vaultPath ? t["settings.folderChange"] : t["settings.folderChoose"]}
            onChoose={() => { void pickFolder(); }}
            disabled={busy}
            status={statusBadge()}
            actions={diary.vaultPath ? (
              <>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={openFolder}
                  disabled={!diary.state?.exists}
                  title={t["settings.folderOpen"]}
                  aria-label={t["settings.folderOpen"]}
                >
                  <FolderOpen size={14} />
                </Button>
                {diary.diaryReady && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={changePassword}
                    title={t["private.changePassword"]}
                    aria-label={t["private.changePassword"]}
                  >
                    <KeyRound size={14} />
                  </Button>
                )}
                {diary.locked && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={unlock}
                    title={t["growth.diary.unlock"]}
                    aria-label={t["growth.diary.unlock"]}
                  >
                    <LockOpen size={14} />
                  </Button>
                )}
                {diary.notPrivate && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={encryptCurrent}
                    disabled={busy}
                    title={t["private.makePrivate"]}
                    aria-label={t["private.makePrivate"]}
                  >
                    <ShieldCheck size={14} />
                  </Button>
                )}
                <Button
                  variant="ghost-danger"
                  size="icon-sm"
                  onClick={() => setRemoving(true)}
                  title={t["settings.diaryRemove"]}
                  aria-label={t["settings.diaryRemove"]}
                >
                  <Trash2 size={14} />
                </Button>
              </>
            ) : undefined}
          />
        </SettingBlock>
      )}

      <VaultPrivacyModal
        open={privacy !== null}
        mode={privacy?.mode ?? "makePrivate"}
        vaultName={privacy ? pathLeafName(privacy.path) : ""}
        vaultPath={privacy?.path ?? ""}
        onClose={closePrivacy}
        onDone={handlePrivacyDone}
      />

      <ConfirmDialog
        open={removing}
        message={t["settings.diaryRemoveConfirm"]}
        confirmLabel={t["settings.diaryRemove"]}
        onConfirm={removeVault}
        onClose={() => setRemoving(false)}
      />
    </section>
  );
}
