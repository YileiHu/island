import { LockKeyhole } from "lucide-react";
import Button from "../Button";
import EmptyState from "../EmptyState";
import { useT } from "../../i18n";

interface Props {
  /** Registered vault display name (the literal name, never the folder name). */
  vaultName: string;
  onUnlock: () => void;
  message?: { title: string; description: string; action: string };
}

/**
 * The one locked-vault placeholder used by both the library workspace and the
 * diary pages. Unlocking always goes through the shared `UnlockVaultModal`
 * owned by `VaultLockProvider`, so there is a single password form.
 */
export default function VaultLockedEmptyState({ vaultName, onUnlock, message }: Props) {
  const { t } = useT();
  const name = vaultName.trim();
  const [before, after] = t["private.lockedDesc"].split("{name}");
  return (
    <EmptyState
      size="module"
      fill
      icon={<LockKeyhole size={32} strokeWidth={1.4} className="text-faint" />}
      title={message?.title ?? t["private.lockedTitle"]}
      description={message?.description ?? (
        name
          ? (
              <>
                {before}
                <span className="text-[var(--accent-text)]">{name}</span>
                {after}
              </>
            )
          : t["private.lockedDescPlain"]
      )}
      actions={(
        <Button variant="primary" size="sm" onClick={onUnlock}>
          {message?.action ?? t["private.unlockToOpen"]}
        </Button>
      )}
    />
  );
}
