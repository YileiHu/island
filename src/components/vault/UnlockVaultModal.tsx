import { useEffect, useRef, useState } from "react";
import { AlertCircle, LockKeyhole, LockOpen } from "lucide-react";
import { useT } from "../../i18n";
import Button from "../Button";
import Input from "../Input";
import Modal from "../Modal";
import Spinner from "../Spinner";

interface Props {
  open: boolean;
  /** Registered vault display name; never the folder / directory name. */
  vaultName: string;
  onClose: () => void;
  onUnlock: (password: string) => Promise<void>;
}

export default function UnlockVaultModal({ open, vaultName, onClose, onUnlock }: Props) {
  const { t } = useT();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  // The provider clears the target as soon as close starts, but the panel
  // stays mounted through its exit animation. Keep the last name so the
  // description does not vanish before the dialog fades out.
  const lastVaultNameRef = useRef("");

  useEffect(() => {
    if (!open) return;
    setPassword("");
    setError("");
    setBusy(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    lastVaultNameRef.current = vaultName.trim();
  }, [open, vaultName]);

  const name = vaultName.trim() || lastVaultNameRef.current;

  const submit = async () => {
    if (busy || !password) return;
    setBusy(true);
    setError("");
    try {
      await onUnlock(password);
    } catch (e) {
      setError(String(e).includes("BAD_PASSWORD") ? t["private.wrongPassword"] : String(e));
      setBusy(false);
    }
  };

  const [before, after] = t["private.lockedDesc"].split("{name}");

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t["private.unlockTitle"]}
      size="sm"
      initialFocusRef={inputRef}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
        className="flex flex-col gap-3"
      >
        <div className="flex flex-col items-center gap-2 text-center">
          <LockKeyhole size={28} strokeWidth={1.4} className="text-faint" />
          <p className="text-caption text-tertiary">
            {name
              ? (
                  <>
                    {before}
                    <span className="text-[var(--accent-text)]">{name}</span>
                    {after}
                  </>
                )
              : t["private.lockedDescPlain"]}
          </p>
        </div>
        <Input
          ref={inputRef}
          type="password"
          value={password}
          onChange={(event) => { setPassword(event.target.value); setError(""); }}
          placeholder={t["private.passwordPlaceholder"]}
          aria-label={t["private.password"]}
          aria-invalid={error ? true : undefined}
          className="w-full"
          disabled={busy}
          autoComplete="current-password"
        />
        {error && (
          <p
            role="alert"
            className="anim-fade-in flex items-start gap-2 rounded-control border border-danger/40 bg-danger/10 px-2.5 py-2 text-caption leading-relaxed text-danger"
          >
            <AlertCircle size={14} className="mt-px flex-shrink-0" />
            <span className="min-w-0 break-words">{error}</span>
          </p>
        )}
        <Button type="submit" variant="primary" size="sm" className="w-full" disabled={busy || !password}>
          {busy ? <Spinner size={14} /> : <LockOpen size={14} />}
          {busy ? t["private.unlocking"] : t["private.unlockToOpen"]}
        </Button>
      </form>
    </Modal>
  );
}
