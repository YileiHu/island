import { NotebookPen } from "lucide-react";
import Button from "../Button";
import EmptyState from "../EmptyState";
import VaultLockedEmptyState from "../vault/VaultLockedEmptyState";
import { useT } from "../../i18n";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { makeSystemTab } from "../../lib/workspace/types";
import type { DiaryVault } from "../../lib/diaryVault";

interface EmptyProps {
  vault: DiaryVault;
  /** Unlock retry from the page that owns the current data refresh. */
  onUnlock: () => void;
  lockedMessage?: React.ComponentProps<typeof VaultLockedEmptyState>["message"];
}

/**
 * Setup / missing / not-private / locked states shared by both diary pages.
 * Configuration lives in Settings → Diary; this page only navigates there.
 */
export function GrowthDiaryVaultEmpty({ vault, onUnlock, lockedMessage }: EmptyProps) {
  const { t } = useT();
  const workspace = useWorkspace();
  const openDiarySettings = () => {
    workspace.openDoc({ ...makeSystemTab("settings"), settingsTarget: { category: "vaults", anchor: "settings-diary" } });
  };

  if (vault.locked) {
    return (
      <VaultLockedEmptyState
        message={lockedMessage}
        vaultName={t["growth.view.diary"]}
        onUnlock={onUnlock}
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
