import { useSettings } from "../../lib/settings";
import { DirectoryActions } from "./StorageOverview";
import { useState } from "react";
import {
  KeyRound,
  Lock,
  LockOpen,
  ShieldCheck,
} from "lucide-react";
import Badge from "../Badge";
import Button from "../Button";
import { SkeletonRows } from "../Skeleton";
import VaultPrivacyModal, { type VaultPrivacyMode } from "../vault/VaultPrivacyModal";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { useDiaryVault } from "../../lib/diaryVault";
import { useVaultLock } from "../../lib/vaultLock";
import { pathLeafName } from "../../lib/paths";
import { FolderPathField, SettingBlock, SettingRow, Slider } from "./controls";

interface Props {
  onSaved: () => void;
}

export default function DiarySection({ onSaved }: Props) {
  const { t } = useT();
  const { values, set } = useSettings();
  const showToast = useToast();
  const diary = useDiaryVault();
  const vaultLock = useVaultLock();
  const [privacy, setPrivacy] = useState<{ mode: VaultPrivacyMode; path: string } | null>(null);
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
    void (async () => {
      try {
        await diary.refresh();
        showToast(t["settings.diaryEncrypted"], "success");
        onSaved();
      } catch {
        showToast(t["common.saveFailed"], "error");
      }
    })();
  };

  const closePrivacy = () => {
    setPrivacy(null);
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
          description={t["root.diaryHint"]}
        >
          <FolderPathField
            value={diary.vaultPath}
            placeholder={t["settings.folderUnavailable"]}
            status={statusBadge()}
            actions={diary.vaultPath ? (
              <>
                <DirectoryActions root={diary.vaultPath} onOpen={openFolder} openDisabled={!diary.state?.exists} />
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
                    title={t["private.makePrivate"]}
                    aria-label={t["private.makePrivate"]}
                  >
                    <ShieldCheck size={14} />
                  </Button>
                )}
              </>
            ) : undefined}
          />
        </SettingBlock>
      )}

        <SettingRow label={t["private.lockAfter"]} description={t["private.lockAfterDesc"]}>
          <Slider value={values.private_lock_minutes} min={1} max={120} step={1}
            format={(v) => t["private.minutes"].replace("{count}", String(v))}
            onChange={(v) => set("private_lock_minutes", v)} />
        </SettingRow>
      <VaultPrivacyModal
        open={privacy !== null}
        mode={privacy?.mode ?? "makePrivate"}
        vaultName={privacy ? pathLeafName(privacy.path) : ""}
        onClose={closePrivacy}
        onDone={handlePrivacyDone}
      />

    </section>
  );
}
