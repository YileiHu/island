import { useEffect, useRef, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import Modal from "./Modal";
import Button from "./Button";
import Input, { Textarea } from "./Input";
import { useT } from "../i18n";

interface PromptModalProps {
  open: boolean;
  title: string;
  icon?: LucideIcon;
  initialValue?: string;
  placeholder?: string;
  multiline?: boolean;
  submitLabel?: string;
  submitting?: boolean;
  selectOnFocus?: boolean;
  onSubmit: (value: string) => void | boolean | Promise<void | boolean>;
  onClose: () => void;
  /** Optional secondary footer action, pinned to the left of Cancel/Save. */
  secondaryAction?: { label: ReactNode; icon?: LucideIcon; onClick: () => void | Promise<void> };
  children?: ReactNode | ((value: string) => ReactNode);
}

export default function PromptModal({
  open,
  title,
  icon,
  initialValue = "",
  placeholder,
  multiline = false,
  submitLabel,
  submitting = false,
  selectOnFocus = false,
  onSubmit,
  onClose,
  secondaryAction,
  children,
}: PromptModalProps) {
  const { t } = useT();
  const [draft, setDraft] = useState(initialValue);
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const busy = submitting || pending;

  useEffect(() => {
    if (!open) return;
    setDraft(initialValue);
    if (!selectOnFocus) return;
    const frame = requestAnimationFrame(() => {
      const input = multiline ? textareaRef.current : inputRef.current;
      if (input && document.activeElement === input) input.select();
    });
    return () => cancelAnimationFrame(frame);
  }, [open, initialValue, multiline, selectOnFocus]);

  const run = async (action: () => void | Promise<void>) => {
    if (submitting || pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    try {
      await action();
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  };

  const submit = () => {
    const value = draft.trim();
    if (!value) return;
    void run(async () => {
      if (await onSubmit(value) !== false) onClose();
    });
  };

  const close = () => { if (!submitting && !pendingRef.current) onClose(); };

  const extra = typeof children === "function" ? children(draft) : children;
  const SecondaryIcon = secondaryAction?.icon;

  return (
    <Modal
      open={open}
      onClose={close}
      title={title}
      icon={icon}
      size="sm"
      scrollFade={false}
      footer={
        <>
          {secondaryAction && (
            <Button
              variant="ghost"
              size="sm"
              className="mr-auto"
              onClick={() => { void run(secondaryAction.onClick); }}
              disabled={busy}
            >
              {SecondaryIcon && <SecondaryIcon size={14} />}
              {secondaryAction.label}
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={close} disabled={busy}>
            {t["resources.cancel"]}
          </Button>
          <Button variant="primary" size="sm" onClick={submit} disabled={!draft.trim() || busy}>
            {submitLabel ?? t["resources.save"]}
          </Button>
        </>
      }
    >
      {multiline ? (
        <Textarea
          ref={textareaRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={placeholder}
          aria-label={placeholder ?? title}
          autoFocus
          readOnly={busy}
          onFocus={selectOnFocus ? (event) => event.currentTarget.select() : undefined}
          rows={4}
          className="w-full max-h-[50vh] min-h-[96px] resize-y overflow-y-auto"
        />
      ) : (
        <Input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={placeholder}
          aria-label={placeholder ?? title}
          autoFocus
          readOnly={busy}
          onFocus={selectOnFocus ? (event) => event.currentTarget.select() : undefined}
          className="w-full"
        />
      )}
      {extra}
    </Modal>
  );
}
