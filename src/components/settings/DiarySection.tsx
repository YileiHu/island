import { useSettings } from "../../lib/settings";
import { useState } from "react";
import {
  FolderOpen,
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
import { SectionHeader, SettingRow, Slider } from "./controls";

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

  const statusBadge = () => {
    if (diary.keyMissing) return <Badge variant="outline">{t["settings.diaryStatusKeyMissing"]}</Badge>;
    if (diary.notPrivate) return <Badge variant="outline">{t["settings.diaryStatusUnencrypted"]}</Badge>;
    if (diary.vaultMissing) return <Badge variant="outline">{t["settings.diaryStatusMissing"]}</Badge>;
    if (diary.locked) {
      return <Badge variant="outline" className="gap-1"><Lock size={10} />{t["settings.diaryStatusLocked"]}</Badge>;
    }
    if (diary.diaryReady) {
      return <Badge variant="outline" className="gap-1"><LockOpen size={10} />{t["settings.diaryStatusPrivate"]}</Badge>;
    }
    return undefined;
  };

  const hint = !diary.vaultPath ? t["settings.folderUnavailable"]
    : diary.vaultMissing ? t["growth.diary.vaultMissingHint"]
      : diary.keyMissing ? t["growth.diary.keyMissingHint"]
        : diary.notPrivate ? t["storage.diaryUnencryptedHint"]
          : diary.locked ? t["storage.diaryLockedHint"] : t["storage.diaryFixedHint"];

  return (
    <section className="space-y-3">
      {!diary.settingsReady ? (
        <SkeletonRows count={2} />
      ) : (
        <SectionHeader
          title={t["storage.diary"]}
          count={statusBadge()}
          description={hint}
          actions={(
            <>
              <Button variant="ghost" size="icon-xs" onClick={() => {
                if (diary.vaultPath) void window.desktop.showItemInFolder(diary.vaultPath);
              }} disabled={!diary.vaultPath || !diary.state?.exists}
                title={t["settings.folderOpen"]} aria-label={t["settings.folderOpen"]}>
                <FolderOpen size={14} />
              </Button>
              {diary.notPrivate && (
                <Button variant="soft" size="xs" onClick={encryptCurrent}>
                  <ShieldCheck size={14} />{t["private.makePrivate"]}
                </Button>
              )}
              {diary.diaryReady && (
                <Button variant="soft" size="xs" onClick={changePassword}>
                  <KeyRound size={14} />{t["private.changePassword"]}
                </Button>
              )}
            </>
          )}
        />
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
        onClose={() => setPrivacy(null)}
        onDone={handlePrivacyDone}
      />
    </section>
  );
}
