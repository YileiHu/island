import { lazy, Suspense, useEffect, useImperativeHandle, useRef, useState, type Ref, type KeyboardEvent, type RefObject } from "react";
import Spinner from "../Spinner";
import { Pencil, Plus } from "lucide-react";
import Button from "../Button";
import { Textarea } from "../Input";
import type { MarkdownEditorHandle } from "../MarkdownEditorField";
import type { MarkdownPoint } from "../../lib/markdownCaret";
import { Skeleton } from "../Skeleton";
import { useT } from "../../i18n";

import type { GrowthArtifactPatch, GrowthChallengePatch, GrowthState } from "../../shared/models";
import { growthText, growthMarkdown } from "../../shared/growthText";
import { useTabGuard } from "../../lib/workspace/sessions";
import { useToast } from "../../lib/toast";
import GrowthSectionHeading from "./GrowthSectionHeading";
import desk from "./TodayDesk.module.css";
import EmptyState from "../EmptyState";
import DashedCard from "../DashedCard";
import ConfirmDialog from "../ConfirmDialog";

const GrowthMarkdown = lazy(() => import("./GrowthMarkdown"));
const MarkdownEditorField = lazy(() => import("../MarkdownEditorField"));

interface Props {
  value: string;
  placeholder: string;
  dirty: boolean;
  saving: boolean;
  markdown?: { editorRef: RefObject<MarkdownEditorHandle | null>; onDraftInput: () => void; point?: MarkdownPoint };
  onChange: (value: string) => void;
  onSave: (value: string) => void;
  onCancel: () => void;
}


function FieldEditor({
  value,
  placeholder,
  dirty,
  saving,
  markdown,
  onChange,
  onSave,
  onCancel,
}: Props) {
  const { t } = useT();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const save = (text: string) => {
    if ((dirty || text !== value) && !saving) onSave(text);
  };

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.focus();
    const end = textarea.value.length;
    textarea.setSelectionRange(end, end);
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      // Escape belongs to the active editor.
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
    <div className="flex flex-col">
      <div className="min-h-0" inert={saving}>
        {markdown ? (
          <Suspense fallback={<Skeleton className="h-64" />}>
            <MarkdownEditorField allowObjects ref={markdown.editorRef} value={value} showInsert={false}
              placeholderText={placeholder} autoFocus initialPoint={markdown.point} onChange={onChange}
              onDraftInput={markdown.onDraftInput}
              onSave={save} onCancel={() => { if (!saving) onCancel(); }} />
          </Suspense>
        ) : <Textarea
          ref={textareaRef}
          value={value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          className="min-h-[120px] w-full resize-none"
        />}
      </div>
      <div className="flex shrink-0 items-center justify-end gap-2 pt-3">
        {markdown && (
          <Button variant="ghost" size="sm" disabled={saving} className="mr-auto"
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
          disabled={!dirty || saving}
          aria-busy={saving}
          onClick={() => save(markdown?.editorRef.current?.read() ?? value)}
        >
          {saving && <Spinner size={14} />}
          {t["growth.save"]}
        </Button>
      </div>
    </div>
  );
}

interface Draft {
  base: string;
  text: string;
  point?: MarkdownPoint;
  nested: boolean;
  saving: boolean;
}

interface FieldBinding {
  value: string;
  persist: (text: string, base: string) => Promise<void>;
  reload: () => Promise<void>;
}

type TextValues = NonNullable<GrowthArtifactPatch["expected"]> & NonNullable<GrowthChallengePatch["expected"]>;

export function growthFieldBinding<T extends { id: number; uid: string }>(
  record: T, onUpdated: (item: T) => void,
  update: (id: number, patch: TextValues & { expected: TextValues }) => Promise<T>,
  select: (state: GrowthState) => T[],
) {
  return (key: keyof T & keyof TextValues): FieldBinding => ({
    value: String(record[key]),
    persist: async (text, base) => {
      const patch = { [key]: text, expected: { [key]: base } };
      onUpdated(await update(record.id, patch));
    },
    reload: async () => {
      const latest = select(await window.desktop.getGrowthState()).find(item => item.uid === record.uid);
      if (!latest) throw new Error("Missing growth record");
      onUpdated(latest);
    },
  });
}

export function useGrowthField({ value, persist, reload }: FieldBinding, markdown: boolean) {
  const { t } = useT();
  const toast = useToast();
  const editorRef = useRef<MarkdownEditorHandle>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const revision = useRef(0);
  const current = useRef<Draft | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [conflict, setConflict] = useState<number | null>(null);
  const change = (next: Draft | null) => {
    revision.current++;
    current.current = next;
    setDraft(next);
  };
  const exit = (focus = true) => {
    change(null);
    setConflict(null);
    if (focus) requestAnimationFrame(() => trigger.current?.focus());
  };
  const normalize = (input: string) => markdown ? growthMarkdown(input) : growthText(input).trim();
  const dirty = (item: Draft | null) => !!item && (item.nested || normalize(item.text) !== item.base);
  const save = async (input: string) => {
    const item = current.current;
    if (!item || item.saving) return;
    const text = normalize(input);
    if (text === item.base) return exit();
    if (item.base !== growthText(value)) return setConflict(revision.current);
    change({ ...item, text: input, nested: false, saving: true });
    try {
      await persist(text, item.base);
      exit();
    } catch (error) {
      change({ ...item, text: input, nested: false, saving: false });
      if (String(error).includes("GROWTH_TEXT_CONFLICT")) setConflict(revision.current);
      else toast(t["common.actionFailed"], "error");
    }
  };
  return {
    value, markdown, trigger, draft, editorRef, revision, save, exit, conflict,
    begin: (point?: MarkdownPoint) => {
      const base = growthText(value);
      change({ base, text: base, point, nested: false, saving: false });
    },
    input: (text?: string) => {
      const item = current.current;
      if (item && !item.saving) change({ ...item, text: text ?? item.text, nested: text === undefined });
    },
    reload: async () => {
      if (revision.current !== conflict) return;
      try {
        await reload();
        if (revision.current === conflict) exit();
      } catch {
        toast(t["common.actionFailed"], "error");
        throw new Error("reload failed");
      }
    },
    dismiss: () => setConflict(null),
    dirty: dirty(draft),
    pending: () => dirty(current.current) || !!current.current?.saving,
    saving: () => !!current.current?.saving,
  };
}

type Field = ReturnType<typeof useGrowthField>;
export type LeaveGuard = (leave: () => void) => void;

/** A parked tab retains every editor. Never read a live block to poll dirty state. */
export function useGrowthDraftGuard(fields: Field[], guard?: Ref<LeaveGuard>) {
  const { t } = useT();
  const [request, setRequest] = useState<{ revision: number; leave: () => void } | null>(null);
  const revision = () => fields.reduce((total, field) => total + field.revision.current, 0);
  const pending = () => fields.some(field => field.pending());
  const saving = () => fields.some(field => field.saving());
  useTabGuard(fields.some(field => field.dirty || field.draft?.saving), {
    pending, revision,
    prepare: async () => saving() ? false : pending() ? "confirm" : true,
  });
  useImperativeHandle(guard, () => (leave) => {
    if (saving()) return;
    if (pending()) setRequest({ revision: revision(), leave });
    else leave();
  });
  return (
    <ConfirmDialog open={!!request} title={t["growth.cardEditorDiscardTitle"]}
      message={t["growth.cardEditorDiscardMessage"]} confirmLabel={t["growth.cardEditorDiscardConfirm"]}
      variant="default" onClose={() => setRequest(null)}
      onConfirm={() => {
        if (!request || request.revision !== revision() || saving()) return;
        fields.forEach(field => field.exit(false));
        request.leave();
      }} />
  );
}

export function GrowthTextSection({ field, title, edit, placeholder, empty = placeholder }: {
  field: Field; title: string; edit: string; placeholder: string; empty?: string;
}) {
  const { t } = useT();
  const { draft, markdown, value } = field;
  return (
    <section className="min-w-0 max-w-[800px]">
      <GrowthSectionHeading title={title}>
        {!draft && (
          <span className={desk.pencil}>
            <Button ref={field.trigger} variant="ghost" size="icon-sm" title={edit} aria-label={edit} onClick={() => field.begin()}>
              <Pencil size={16} />
            </Button>
          </span>
        )}
      </GrowthSectionHeading>
      {draft ? (
        <FieldEditor value={draft.text} placeholder={placeholder} dirty={field.dirty} saving={draft.saving}
          markdown={markdown ? { editorRef: field.editorRef, onDraftInput: () => field.input(), point: draft.point } : undefined}
          onChange={field.input} onSave={field.save} onCancel={() => field.exit()} />
      ) : !value.trim() ? (
        <DashedCard className="w-full" label={edit} onClick={() => field.begin()}>
          <EmptyState size="card" text={empty} />
        </DashedCard>
      ) : markdown ? (
        <Suspense fallback={<Skeleton className="h-20" />}>
          <GrowthMarkdown content={value} onEdit={field.begin} />
        </Suspense>
      ) : (
        <p className="whitespace-pre-wrap text-body leading-[1.85] text-secondary [overflow-wrap:anywhere]">{value}</p>
      )}
      <ConfirmDialog open={field.conflict !== null} title={t["growth.textConflict"]}
        message={t["growth.textConflictMessage"]} confirmLabel={t["common.reload"]}
        variant="default" onConfirm={field.reload} onClose={field.dismiss} />
    </section>
  );
}
