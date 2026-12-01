import { NotebookPen } from "lucide-react";
import Button from "../Button";
import EmptyState from "../EmptyState";
import { useT } from "../../i18n";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { openSettingsCategory } from "../../lib/settingsNavigation";
import type { DiaryVault } from "../../lib/diaryVault";

interface EmptyProps {
  vault: DiaryVault;
  /** Unlock retry from the page that owns the current data refresh. */
  onUnlock: () => void;
}

/**
 * Setup / missing / not-private / locked states shared by both diary pages.
 * Configuration lives in Settings → Diary; this page only navigates there.
 */
export function GrowthDiaryVaultEmpty({ vault, onUnlock }: EmptyProps) {
  const { t } = useT();
  const workspace = useWorkspace();
  const openDiarySettings = () => {
    workspace.showModule("settings");
    openSettingsCategory("vaults", "settings-diary");
  };

  if (vault.locked) {
    return (
      <EmptyState
        size="module"
        fill
        icon={<NotebookPen size={32} className="text-faint" />}
        title={t["growth.diary.locked"]}
        description={t["growth.diary.lockedHint"]}
        actions={(
          <Button variant="primary" size="sm" onClick={onUnlock}>
            {t["growth.diary.unlock"]}
          </Button>
        )}
      />
    );
  }

  if (vault.keyMissing) {
    return (
      <EmptyState
        size="module"
        fill
        icon={<NotebookPen size={32} className="text-faint" />}
        title={t["growth.diary.keyMissing"]}
        description={t["growth.diary.keyMissingHint"]}
        actions={(
          <Button variant="secondary" size="sm" onClick={openDiarySettings}>
            {t["growth.diary.openSettings"]}
          </Button>
        )}
      />
    );
  }

  if (vault.notPrivate) {
    return (
      <EmptyState
        size="module"
        fill
        icon={<NotebookPen size={32} className="text-faint" />}
        title={t["growth.diary.notPrivate"]}
        description={t["growth.diary.notPrivateHint"]}
        actions={(
          <Button variant="primary" size="sm" onClick={openDiarySettings}>
            {t["growth.diary.openSettings"]}
          </Button>
        )}
      />
    );
  }

  return (
    <EmptyState
      size="module"
      fill
      icon={<NotebookPen size={32} className="text-faint" />}
      title={vault.vaultMissing ? t["growth.diary.vaultMissing"] : t["growth.diary.noVault"]}
      description={t["growth.diary.noVaultHint"]}
      actions={(
        <Button variant="primary" size="sm" onClick={openDiarySettings}>
          {t["growth.diary.openSettings"]}
        </Button>
      )}
    />
  );
}
