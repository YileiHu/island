import { useEffect, useId, useLayoutEffect, useRef, useState, type ChangeEvent } from "react";
import { Check, Copy, Download, KeyRound, LockKeyhole, LockOpen, ShieldCheck } from "lucide-react";
import { useT } from "../../i18n";
import { animateMotion, motionDurationMs } from "../../lib/motion";
import Button from "../Button";
import Modal from "../Modal";
import PasswordInput from "../PasswordInput";
import SelectionCheck from "../SelectionCheck";
import Spinner from "../Spinner";

export type VaultPrivacyMode = "makePrivate" | "changePassword" | "enable";
type Props = { open: boolean; onClose: () => void } & (
  | { mode: VaultPrivacyMode; recoveryEnabled?: boolean; onDone: () => void }
  | { mode: "unlock"; onUnlock: (password: string) => Promise<void>; formClassName?: string }
);
type Step = Props["mode"] | "recover" | "reset" | "missing" | "save" | "skip";
type Action = "submit" | "forgot" | "copy" | "export";
type Field = "current" | "next" | "repeat";
type Problem = { field?: Field; message: string };

export default function VaultPrivacyModal(props: Props) {
  const { t } = useT();
  const { open, mode, onClose } = props;
  const formId = useId();
  const [step, setStep] = useState<Step>(mode);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [code, setCode] = useState("");
  const [succeeded, setSucceeded] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState<Action | null>(null);
  const [error, setError] = useState<Problem | null>(null);
  const [notice, setNotice] = useState("");
  const currentRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLInputElement>(null);
  const repeatRef = useRef<HTMLInputElement>(null);
  const copyRef = useRef<HTMLButtonElement>(null);
  const exportRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const session = useRef(0);
  const lastAction = useRef<Action | null>(null);
  const busy = pending !== null;
  const replacing = mode === "enable" && props.recoveryEnabled;

  function go(to: Step) {
    setStep(to);
    setError(null);
    setNotice("");
    setSaved(false);
  }

  function clearSecrets() {
    setCurrent("");
    setNext("");
    setRepeat("");
    setCode("");
  }

  useLayoutEffect(() => {
    if (open) {
      go(mode);
      setSucceeded(false);
      setPending(null);
    } else clearSecrets();
    return () => { session.current++; };
  }, [open, mode]);

  useEffect(() => {
    if (!open) return;
    const cancel = () => { session.current++; onClose(); };
    const off = window.desktop.onVaultLocked(cancel);
    const dismiss = window.desktop.onDismissDiaryCredentials(cancel);
    return () => { off(); dismiss(); };
  }, [open, onClose]);

  useEffect(() => {
    if (!code) return;
    return () => { void window.desktop.cancelDiaryRecovery(code).catch(() => {}); };
  }, [code]);

  const needsCurrent = ["unlock", "enable", "recover", "changePassword"].includes(step);
  const needsNew = ["makePrivate", "changePassword", "reset"].includes(step);
  const initialFocus = needsCurrent ? currentRef : needsNew ? nextRef : step === "save" ? copyRef : backRef;
  const disabled = busy || !open || (needsCurrent && !current) || (needsNew && (!next || !repeat))
    || (step === "save" && !saved);

  // Changing steps replaces the form. Returning from the file dialog should keep keyboard focus on Export.
  useEffect(() => {
    if (!open || busy) return;
    const target = step === "save" && lastAction.current === "export" ? exportRef : initialFocus;
    target.current?.focus();
  }, [step, open, busy, initialFocus]);

  useEffect(() => {
    if (!open || busy || !error?.field) return;
    const field = { current: currentRef, next: nextRef, repeat: repeatRef }[error.field].current;
    field?.focus();
    field?.select();
    const duration = motionDurationMs("base");
    if (!duration || !field?.parentElement || document.hidden) return;
    const feedback = animateMotion(field.parentElement,
      [0, -3, 2, -1, 0].map(x => ({ translate: `${x}px` })), { duration });
    return () => feedback.cancel();
  }, [open, busy, error]);

  const [title, description, action] = {
    unlock: [t["private.unlockTitle"], t["private.protected"], t["private.unlock"]],
    makePrivate: [t["private.makePrivateTitle"], t["private.createHint"], t["private.next"]],
    changePassword: [t["private.changePasswordTitle"], t["private.changeHint"], t["common.save"]],
    enable: [t["private.recovery"], replacing ? t["private.replaceHint"] : t["private.enableHint"], t["private.generate"]],
    recover: [t["private.forgotTitle"], t["private.recoverHint"], t["private.next"]],
    reset: [t["private.reset"], t["private.resetHint"], t["private.next"]],
    missing: [t["private.missing"], configured ? t["private.missingHint"] : t["private.notEnabled"], t["private.return"]],
    save: [t["private.saveKey"], t["private.saveHint"], t["private.done"]],
    skip: [t["private.skipTitle"], t["private.makePrivateWarning"], t["private.skipConfirm"]],
  }[step];
  const icon = step === "unlock" ? (succeeded ? LockOpen : LockKeyhole)
    : step === "makePrivate" || step === "save" ? ShieldCheck : KeyRound;

  function back() {
    if (step === "skip") { go("save"); return; }
    clearSecrets();
    go(step === "reset" || (step === "save" && mode === "unlock") ? "recover" : mode);
  }

  async function run(action: Action) {
    if (busy || !open) return;
    const request = session.current;
    lastAction.current = action;
    setPending(action);
    setError(null);
    setNotice("");
    try {
      if (action === "copy") {
        await navigator.clipboard.writeText(code);
        if (request === session.current) setNotice(t["private.copied"]);
      } else if (action === "export") {
        const written = await window.desktop.exportDiaryRecovery(code);
        if (written && request === session.current) setNotice(t["private.exported"]);
      } else if (action === "forgot") {
        const state = await window.desktop.getDiaryVaultState();
        if (request !== session.current) return;
        if (state.looksEncrypted) throw Error("DIARY_KEY_MISSING");
        if (state.recoveryEnabled === undefined) { setError({ message: t["private.unavailable"] }); return; }
        setCurrent("");
        setConfigured(state.recoveryEnabled);
        go(state.recoveryEnabled ? "recover" : "missing");
      } else await submit(request);
    } catch (e) {
      if (request !== session.current) return;
      const raw = String(e);
      if (raw.includes("BAD_PASSWORD")) {
        setError({ field: "current", message: t["private.wrongPassword"] });
      } else if (raw.includes("BAD_RECOVERY")) {
        go("recover");
        setError({ field: "current", message: t["private.badKey"] });
      } else {
        setError({ message: raw.includes("DIARY_KEY_MISSING") ? t["growth.diary.keyMissingHint"]
          : raw.includes("PREVIEW_EXPIRED") || raw.includes("DIARY_KEY_CHANGED") ? t["private.expired"]
          : action === "copy" ? t["menu.clipboardFailed"]
          : action === "export" ? t["private.exportFailed"] : t["private.failed"] });
      }
    } finally {
      if (request === session.current) setPending(null);
    }
  }

  async function submit(request: number) {
    if (needsNew && next.length < 4) { setError({ field: "next", message: t["private.passwordTooShort"] }); return; }
    if (needsNew && repeat !== next) { setError({ field: "repeat", message: t["private.passwordMismatch"] }); return; }
    if (step === "unlock" && props.mode === "unlock") {
      await props.onUnlock(current);
      if (request === session.current) setSucceeded(true);
      return;
    }
    if (step === "recover") {
      await window.desktop.verifyDiaryRecovery(current);
      if (request === session.current) go("reset");
      return;
    }
    if (step === "changePassword") {
      await window.desktop.changeDiaryPassword(current, next);
    } else if (step === "save" || step === "skip") {
      if (step === "skip") await window.desktop.initializeDiary(next);
      else await window.desktop.confirmDiaryRecovery(code);
      if (request !== session.current) return;
      if (props.mode === "unlock") {
        try { await props.onUnlock(next); }
        catch {
          if (request !== session.current) return;
          clearSecrets();
          go("unlock");
          setNotice(t["private.resetDone"]);
        }
        return;
      }
    } else {
      const key = await window.desktop.prepareDiaryRecovery(
        step === "makePrivate" ? "create" : step === "enable" ? "enable" : "reset", current, next);
      if (request !== session.current) return window.desktop.cancelDiaryRecovery(key);
      setCode(key);
      setCurrent("");
      setRepeat("");
      go("save");
      return;
    }
    if (request !== session.current) return;
    if (props.mode !== "unlock") props.onDone();
    onClose();
  }

  const currentLabel = step === "recover" ? t["private.recovery"] :
    step === "unlock" ? t["private.password"] : t["private.currentPassword"];
  const update = (setter: (v: string) => void) => (e: ChangeEvent<HTMLInputElement>) => {
    setter(e.target.value);
    setError(null);
    setNotice("");
  };
  const canBack = step !== mode;
  const noticeNode = notice && (
    <p role="status" className={`motion-fade flex items-center gap-1.5 text-control text-success ${
      step === "save" ? "justify-center" : ""}`}>
      <Check size={14} className="shrink-0" aria-hidden />{notice}
    </p>
  );
  const footer = <>
    {step === "unlock" && <Button variant="ghost" className="mr-auto" disabled={busy}
      onClick={() => void run("forgot")}>
      {pending === "forgot" && <Spinner size={14} />}{t["private.forgot"]}
    </Button>}
    {step === "recover" && <Button variant="ghost" className="mr-auto" disabled={busy}
      onClick={() => { setCurrent(""); go("missing"); }}>{t["private.noKey"]}</Button>}
    {step === "save" && mode === "makePrivate" && <Button variant="ghost" className="mr-auto"
      disabled={busy} onClick={() => go("skip")}>{t["private.skip"]}</Button>}
    {canBack && (step === "missing"
      ? <Button ref={backRef} variant="primary" disabled={busy} onClick={back}>{action}</Button>
      : <Button ref={backRef} variant="secondary" disabled={busy} onClick={back}>{t["private.back"]}</Button>)}
    {step !== "missing" && <Button type="submit" form={formId} disabled={disabled}>
      {pending === "submit" && <Spinner size={14} />}
      {pending === "submit" && step === "unlock" ? t["private.unlocking"] : action}
    </Button>}
  </>;

  return (
    <Modal open={open} size="sm" title={title} icon={icon} initialFocusRef={initialFocus} footer={footer}
      closeOnBackdrop={!busy && !canBack} closeOnEscape={!busy} onClose={() => { if (!busy) onClose(); }}>
      <form id={formId} key={step} className={`flex flex-col gap-4 ${
        props.mode === "unlock" && step === "unlock" ? props.formClassName ?? "" : ""
      }`} aria-busy={busy} onSubmit={e => {
        e.preventDefault();
        if (!disabled && step !== "missing") void run("submit");
      }}>
        <p className="text-control leading-relaxed text-secondary">{description}</p>
        {needsCurrent && <PasswordInput ref={currentRef} value={current} disabled={busy || !open}
          onChange={update(setCurrent)} label={needsNew ? currentLabel : undefined}
          placeholder={needsNew ? undefined : step === "unlock" ? t["private.passwordPlaceholder"] : currentLabel}
          aria-label={currentLabel} error={error?.field === "current" ? error.message : undefined}
          autoComplete={step === "recover" ? "off" : "current-password"} />}
        {needsNew && <>
          <PasswordInput ref={nextRef} value={next} disabled={busy || !open}
            onChange={update(setNext)} label={t["private.newPassword"]} placeholder={t["private.minimum"]}
            autoComplete="new-password" error={error?.field === "next" ? error.message : undefined} />
          <PasswordInput ref={repeatRef} value={repeat} disabled={busy || !open} onChange={update(setRepeat)}
            label={t["private.passwordConfirm"]} autoComplete="new-password"
            error={error?.field === "repeat" ? error.message : undefined} />
        </>}
        {step === "save" && <>
          <div className="space-y-3">
            <code className="field-inset block min-h-16 select-text break-words rounded-control border p-3 text-center font-mono text-body leading-relaxed tracking-wider text-primary">
              {open && <>{code.slice(0, 19)}<br />{code.slice(20)}</>}
            </code>
            <div className="flex flex-wrap justify-center gap-2">
              <Button ref={copyRef} variant="secondary" size="sm" type="button" disabled={busy}
                onClick={() => void run("copy")}>
                {pending === "copy" ? <Spinner size={14} /> : <Copy size={14} />}{t["private.copy"]}
              </Button>
              <Button ref={exportRef} variant="secondary" size="sm" type="button" disabled={busy}
                onClick={() => void run("export")}>
                {pending === "export" ? <Spinner size={14} /> : <Download size={14} />}{t["private.export"]}
              </Button>
            </div>
            {noticeNode}
          </div>
          <Button type="button" variant="plain" role="checkbox" aria-checked={saved}
            disabled={busy} onClick={() => setSaved(!saved)}>
            <SelectionCheck checked={saved} />{t["private.saved"]}
          </Button>
        </>}
        {step !== "save" && noticeNode}
        {error && !error.field && <p role="alert" className="text-control text-danger">{error.message}</p>}
      </form>
    </Modal>
  );
}
