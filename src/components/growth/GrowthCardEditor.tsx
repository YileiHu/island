import { useEffect, useRef, type KeyboardEvent } from "react";
import { Loader2 } from "lucide-react";
import Button from "../Button";
import { Textarea } from "../Input";
import { useT } from "../../i18n";

interface Props {
  value: string;
  placeholder: string;
  /** Footer hint; truncated when the card is narrow. */
  hint?: string;
  dirty: boolean;
  saving: boolean;
  /** Two-column layout: fill the card body; otherwise use the min height. */
  fillHeight: boolean;
  minHeightClassName?: string;
  onChange: (value: string) => void;
  onSave: () => void;
  onCancel: () => void;
}

/**
 * Inline editor for the challenge process / reflection cards. The action bar is
 * pinned below the textarea so it never scrolls out of reach, and Esc cancels
 * the edit instead of closing the detail modal.
 */
export default function GrowthCardEditor({
  value,
  placeholder,
  hint,
  dirty,
  saving,
  fillHeight,
  minHeightClassName = "min-h-[220px]",
  onChange,
  onSave,
  onCancel,
}: Props) {
  const { t } = useT();
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.focus();
    const end = textarea.value.length;
    textarea.setSelectionRange(end, end);
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Escape") {
      // The modal stack listens for Escape on document; stop it here so the
      // first press cancels the edit rather than closing the whole detail.
      event.preventDefault();
      event.stopPropagation();
      if (!saving) onCancel();
      return;
    }
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      if (dirty && !saving) onSave();
    }
  };

  return (
    <div className={`flex flex-col ${fillHeight ? "min-h-0 flex-1" : ""}`}>
      <div className={`min-h-0 p-3 ${fillHeight ? "flex flex-1" : ""}`}>
        <Textarea
          ref={textareaRef}
          value={value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          className={`w-full resize-none ${fillHeight ? "min-h-0 flex-1" : minHeightClassName}`}
        />
      </div>
      <div className="flex flex-shrink-0 items-center gap-2 px-3 pb-3">
        {hint && (
          <span className="min-w-0 flex-1 truncate text-caption text-faint" title={hint}>
            {hint}
          </span>
        )}
        <span className="ml-auto flex-shrink-0 text-caption text-faint">
          {t["growth.cardEditorShortcut"]}
        </span>
        <Button variant="secondary" size="xs" disabled={saving} onClick={onCancel}>
          {t["growth.cancel"]}
        </Button>
        <Button
          variant="primary"
          size="xs"
          disabled={!dirty || saving}
          aria-busy={saving}
          onClick={onSave}
        >
          {saving && <Loader2 size={12} className="animate-spin" />}
          {t["growth.save"]}
        </Button>
      </div>
    </div>
  );
}
