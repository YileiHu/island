import { useEffect, useRef, useState } from "react";
import { KeyRound, LockKeyhole, ShieldCheck } from "lucide-react";
import { useT } from "../../i18n";
import Button from "../Button";
import Input from "../Input";
import Modal from "../Modal";
import Spinner from "../Spinner";

export type VaultPrivacyMode = "makePrivate" | "changePassword";

interface Props {
  open: boolean;
  mode: VaultPrivacyMode;
  vaultName: string;
  vaultPath: string;
  onClose: () => void;
  onDone: () => void;
}

const MIN_PASSWORD_LENGTH = 4;

export default function VaultPrivacyModal({
  open,
  mode,
  vaultName,
  vaultPath,
  onClose,
  onDone,
}: Props) {
  const { t } = useT();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setPassword("");
    setConfirm("");
    setCurrentPassword("");
    setBusy(false);
    setError("");
  }, [open, mode]);

  const validateNewPassword = (): string => {
    if (password.length < MIN_PASSWORD_LENGTH) return t["private.passwordTooShort"];
    if (mode !== "changePassword" && password !== confirm) return t["private.passwordMismatch"];
    return "";
  };

  const submit = async () => {
    if (busy) return;
    const invalid = validateNewPassword();
    if (invalid) {
      setError(invalid);
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (mode === "makePrivate") {
        await window.desktop.makeVaultPrivate(vaultPath, password);
      } else {
        await window.desktop.changeVaultPassword(vaultPath, currentPassword, password);
      }
      onDone();
      onClose();
    } catch (e) {
      const raw = String(e);
      setError(raw.includes("BAD_PASSWORD")
        ? t["private.wrongPassword"]
        : `${mode === "makePrivate" ? t["private.makePrivateFailed"] : t["private.changePasswordFailed"]} (${raw})`);
      setBusy(false);
    }
  };

  const title = mode === "makePrivate"
    ? t["private.makePrivateTitle"] : t["private.changePasswordTitle"];
  const Icon = mode === "makePrivate" ? ShieldCheck : KeyRound;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      icon={Icon}
      size="sm"
      closeOnBackdrop={!busy}
      closeOnEscape={!busy}
      initialFocusRef={inputRef}
    >
      {mode === "makePrivate" && (
        <div className="mb-4 rounded-control border border-warning/40 bg-warning/10 px-3 py-2.5 text-caption text-secondary leading-relaxed">
          <p>{t["private.makePrivateDesc"].replace("{name}", vaultName)}</p>
          <p className="mt-1.5 text-warning">{t["private.makePrivateWarning"]}</p>
        </div>
      )}


      {mode === "changePassword" && (
        <>
          <label className="block text-caption text-tertiary mb-1.5">{t["private.currentPassword"]}</label>
          <Input
            ref={inputRef}
            type="password"
            value={currentPassword}
            onChange={(event) => { setCurrentPassword(event.target.value); setError(""); }}
            className="w-full mb-3"
            disabled={busy}
            autoComplete="current-password"
          />
        </>
      )}

        <>
          <label className="block text-caption text-tertiary mb-1.5">
            {mode === "changePassword" ? t["private.newPassword"] : t["private.password"]}
          </label>
          <Input
            ref={mode === "changePassword" ? undefined : inputRef}
            type="password"
            value={password}
            onChange={(event) => { setPassword(event.target.value); setError(""); }}
            placeholder={t["private.passwordPlaceholder"]}
            className="w-full"
            disabled={busy}
            autoComplete="new-password"
          />
          {mode === "makePrivate" && (
            <Input
              type="password"
              value={confirm}
              onChange={(event) => { setConfirm(event.target.value); setError(""); }}
              placeholder={t["private.passwordConfirm"]}
              className="w-full mt-3"
              disabled={busy}
              autoComplete="new-password"
            />
          )}
        </>

      {error && <p className="mt-3 text-caption text-danger break-words">{error}</p>}

      <div className="flex justify-end gap-2 mt-5">
        <Button variant="secondary" size="sm" onClick={onClose} disabled={busy}>
          {t["private.cancel"]}
        </Button>
        <Button
          variant="primary"
          size="sm"
          onClick={() => { void submit(); }}
          disabled={busy || !password}
        >
          {busy ? <Spinner size={14} /> : t["private.done"]}
        </Button>
      </div>
    </Modal>
  );
}
