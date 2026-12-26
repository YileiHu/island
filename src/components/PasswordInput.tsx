import { forwardRef, useEffect, useId, useState, type ComponentPropsWithoutRef } from "react";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { useT } from "../i18n";
import Button from "./Button";
import Input from "./Input";

interface Props extends Omit<ComponentPropsWithoutRef<"input">, "type"> {
  label?: string;
  error?: string;
}

const PasswordInput = forwardRef<HTMLInputElement, Props>(function PasswordInput(
  { label, error, id, className, disabled, ...props }, ref,
) {
  const { t } = useT();
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const [visible, setVisible] = useState(false);
  const [caps, setCaps] = useState(false);

  useEffect(() => {
    const hide = () => { setVisible(false); setCaps(false); };
    if (disabled) { hide(); return; }
    window.addEventListener("blur", hide);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("blur", hide);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [disabled]);

  const shown = visible && !disabled;
  const masked = !shown && String(props.value ?? "").length > 0;
  const Icon = shown ? EyeOff : Eye;
  const name = label ?? props["aria-label"] ?? t["private.password"];
  const toggleLabel = (shown ? t["private.hide"] : t["private.show"]).replace("{field}", name);
  return (
    <div className="min-w-0 space-y-1.5" onKeyDown={e => setCaps(e.getModifierState("CapsLock"))}
      onKeyUp={e => setCaps(e.getModifierState("CapsLock"))} onBlur={() => setCaps(false)}>
      {label && <label className="block text-caption text-muted" htmlFor={fieldId}>{label}</label>}
      <div className="relative flex items-center">
        <KeyRound size={15} className="pointer-events-none absolute left-3 text-tertiary" />
        <Input {...props} ref={ref} id={fieldId} type={shown ? "text" : "password"} disabled={disabled}
          autoCapitalize="none" autoCorrect="off" spellCheck={false}
          aria-invalid={error ? true : props["aria-invalid"]}
          aria-describedby={error ? fieldId + "-error" : props["aria-describedby"]}
          className={`w-full min-w-0 pl-9 pr-10 ${
            masked ? "!pt-[6px] !pb-[10px] !text-[20px] !leading-[21px] tracking-[0.08em]" : ""
          } ${className ?? ""}`} />
        <div className="absolute inset-y-0 right-1 flex items-center">
          <Button variant="plain" size="icon-sm" type="button" disabled={disabled}
            title={toggleLabel} aria-label={toggleLabel} aria-controls={fieldId}
            onMouseDown={e => e.preventDefault()} onClick={() => setVisible(v => !v)}>
            <Icon size={16} />
          </Button>
        </div>
      </div>
      {error && <p id={fieldId + "-error"} role="alert" className="text-control text-danger">{error}</p>}
      {caps && <p role="status" className="text-control text-warning">{t["private.caps"]}</p>}
    </div>
  );
});

export default PasswordInput;
