import { useState } from "react";
import { FolderOpen, Lock, LockOpen, ShieldCheck } from "lucide-react";
import { useT } from "../../i18n";
import { useDiaryVault } from "../../lib/diaryVault";
import { useSettings } from "../../lib/settings";
import { useToast } from "../../lib/toast";
import Badge from "../Badge";
import Button from "../Button";
import { SkeletonRows } from "../Skeleton";
import VaultPrivacyModal, { type VaultPrivacyMode } from "../vault/VaultPrivacyModal";
import { SectionHeader, SettingRow, Slider, TextField } from "./controls";

interface Props {
  onSaved: () => void;
}

export default function DiarySection({ onSaved }: Props) {
  const { t } = useT();
  const { values, set } = useSettings();
  const showToast = useToast();
  const diary = useDiaryVault();
  const [privacy, setPrivacy] = useState<VaultPrivacyMode | null>(null);
  const [modalMode, setModalMode] = useState<VaultPrivacyMode>("makePrivate");
  const openPrivacy = (next: VaultPrivacyMode) => {
    setModalMode(next);
    setPrivacy(next);
  };
  const recovery = diary.state?.recoveryEnabled;
  const encrypted = diary.locked || diary.diaryReady;

  const handlePrivacyDone = () => {
    const message = privacy === "enable" ? t["private.updated"]
      : privacy === "changePassword" ? t["private.changePasswordDone"] : t["settings.diaryEncrypted"];
    void diary.refresh();
    showToast(message, "success");
    onSaved();
  };

  const fail = () => showToast(t["common.actionFailed"], "error");
  const toggleLock = () => {
    if (diary.locked) diary.vaultLock.requestUnlock(diary.vaultPath);
    else void diary.vaultLock.lock(diary.vaultPath).catch(fail);
  };

  if (!diary.settingsReady) return <SkeletonRows count={3} />;

  const status = diary.keyMissing ? t["settings.diaryStatusKeyMissing"]
    : diary.notPrivate ? t["settings.diaryStatusUnencrypted"]
      : diary.vaultMissing ? t["settings.diaryStatusMissing"]
        : diary.locked ? t["settings.diaryStatusLocked"]
          : diary.diaryReady ? t["settings.diaryStatusPrivate"] : undefined;
  const hint = !diary.vaultPath ? t["settings.folderUnavailable"]
    : diary.vaultMissing ? t["settings.diaryHintMissing"]
      : diary.keyMissing ? t["settings.diaryHintKeyMissing"]
        : diary.notPrivate ? t["storage.diaryUnencryptedHint"]
          : diary.locked ? t["storage.diaryLockedHint"] : t["storage.diaryFixedHint"];
  const lockLabel = diary.locked ? t["private.unlockTitle"] : t["growth.diary.lock"];

  return (
    <section className="space-y-3">
      <SectionHeader
        title={t["storage.diary"]}
        count={status && <Badge variant="outline">{status}</Badge>}
        description={hint}
        actions={<>
          <Button variant="ghost" size="icon-xs" disabled={!diary.state?.exists}
            title={t["settings.folderOpen"]} aria-label={t["settings.folderOpen"]}
            onClick={() => { void window.desktop.showItemInFolder(diary.vaultPath).catch(fail); }}>
            <FolderOpen size={14} />
          </Button>
          {encrypted && <Button variant="ghost" size="icon-xs" title={lockLabel} aria-label={lockLabel}
            onClick={toggleLock}>
            {diary.locked ? <LockOpen size={14} /> : <Lock size={14} />}
          </Button>}
        </>}
      />
      <SettingRow anchor="diary_cover_title" label={t["settings.diaryCoverTitle"]} description={t["settings.diaryCoverTitleHint"]}>
        <div className="w-56 max-w-full">
          <TextField value={values.diary_cover_title} ariaLabel={t["settings.diaryCoverTitle"]} placeholder={t["growth.diary.coverTitle"]}
            onCommit={name => set("diary_cover_title", name.trim())} />
        </div>
      </SettingRow>
      {(encrypted || diary.notPrivate) && (
        <SettingRow anchor="password" label={t["private.diaryPassword"]}
          description={encrypted ? t["private.diaryPasswordChangeDesc"] : t["private.diaryPasswordDesc"]}>
          <Button variant="soft" size="sm" onClick={() => openPrivacy(encrypted ? "changePassword" : "makePrivate")}>
            {!encrypted && <ShieldCheck size={14} />}
            {encrypted ? t["private.changePassword"] : t["private.makePrivate"]}
          </Button>
        </SettingRow>
      )}
      {encrypted && (
        <SettingRow anchor="recovery"
          label={<span className="flex flex-wrap items-center gap-2">
            {t["private.recovery"]}
            <Badge variant="outline">{recovery === undefined
              ? t["private.recoveryUnknown"] : recovery ? t["private.enabled"] : t["private.disabled"]}</Badge>
          </span>}
          description={recovery === undefined ? t["private.unavailable"] : t["private.recoveryDesc"]}>
          <Button variant="soft" size="sm" disabled={recovery === undefined} onClick={() => openPrivacy("enable")}>
            {recovery ? t["private.regenerate"] : t["private.generate"]}
          </Button>
        </SettingRow>
      )}
      {encrypted && (
        <SettingRow anchor="private_lock_minutes" label={t["private.lockAfter"]} description={t["private.lockAfterDesc"]}>
          <Slider ariaLabel={t["private.lockAfter"]} value={values.private_lock_minutes} min={1} max={120} step={1}
            format={(v) => t["private.minutes"].replace("{count}", String(v))}
            onChange={(v) => set("private_lock_minutes", v)} />
        </SettingRow>
      )}
      <VaultPrivacyModal
        open={privacy !== null}
        mode={modalMode}
        recoveryEnabled={recovery}
        onClose={() => setPrivacy(null)}
        onDone={handlePrivacyDone}
      />
    </section>
  );
}
