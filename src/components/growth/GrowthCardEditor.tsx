import { lazy, Suspense, useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { Loader2, Plus } from "lucide-react";
import Button from "../Button";
import { Textarea } from "../Input";
import type { MarkdownEditorHandle } from "../MarkdownEditorField";
import { Skeleton } from "../Skeleton";
import { useT } from "../../i18n";

const MarkdownEditorField = lazy(() => import("../MarkdownEditorField"));

interface Props {
  value: string;
  placeholder: string;
  dirty: boolean;
  saving: boolean;
  /** Two-column layout: fill the card body; otherwise use the min height. */
  fillHeight: boolean;
  minHeightClassName?: string;
  markdown?: { editorRef: RefObject<MarkdownEditorHandle | null> };
  onChange: (value: string) => void;
  onSave: (value: string) => void;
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
  dirty,
  saving,
  fillHeight,
  minHeightClassName = "min-h-[220px]",
  markdown,
  onChange,
  onSave,
  onCancel,
}: Props) {
  const { t } = useT();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [activeDraftEdited, setActiveDraftEdited] = useState(false);
  const save = (text: string) => {
    if ((dirty || activeDraftEdited || text !== value) && !saving) onSave(text);
  };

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
      save(value);
    }
  };

  return (
    <div className={`flex flex-col ${fillHeight ? "min-h-0 flex-1" : ""}`}>
      <div className={`min-h-0 p-3 ${fillHeight ? "flex flex-1" : ""}`}>
        {markdown ? (
          <Suspense fallback={<Skeleton className={fillHeight ? "min-h-0 flex-1" : "h-64"} />}>
            <MarkdownEditorField ref={markdown.editorRef} value={value} showInsert={false}
              className={fillHeight ? "min-h-0 flex-1 overflow-y-auto" : ""}
              placeholderText={placeholder} autoFocus onChange={(text) => {
                setActiveDraftEdited(false);
                onChange(text);
              }}
              onDraftInput={() => setActiveDraftEdited(true)}
              onSave={save} onCancel={() => { if (!saving) onCancel(); }} />
          </Suspense>
        ) : <Textarea
          ref={textareaRef}
          value={value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          className={`w-full resize-none ${fillHeight ? "min-h-0 flex-1" : minHeightClassName}`}
        />}
      </div>
      <div className="flex flex-shrink-0 items-center gap-2 px-3 pb-3">
        {markdown && (
          <Button variant="ghost" size="sm" className="mr-auto"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => markdown.editorRef.current?.openInsert()}>
            <Plus size={14} />{t["insert.title"]}
          </Button>
        )}
        <Button variant="secondary" size="sm" disabled={saving} onClick={onCancel}>
          {t["growth.cancel"]}
        </Button>
        <Button
          variant="primary"
          size="sm"
          disabled={(!dirty && !activeDraftEdited) || saving}
          aria-busy={saving}
          onClick={() => save(markdown?.editorRef.current?.read() ?? value)}
        >
          {saving && <Loader2 size={14} className="animate-spin" />}
          {t["growth.save"]}
        </Button>
      </div>
    </div>
  );
}
