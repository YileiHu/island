import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import Button from "../Button";
import DateField from "../DateField";
import Input from "../Input";
import { useElementSize } from "../useElementSize";
import SelectButton from "../SelectButton";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { capabilityGroupsByDomain } from "../../lib/capabilityGroups";
import { dateKey, shortDateKey } from "../../lib/dates";
import type { GrowthCapability, GrowthDomain } from "../../shared/models";
import type { GrowthTaskDefaults } from "./types";
import { useGrowth } from "./GrowthProvider";
import { taskInlineFields } from "./taskDrawerLayout";

interface Draft {
  title: string;
  date: string;
  capabilityId: string;
}

interface Props {
  children: ReactNode;
  domains: GrowthDomain[];
  capabilities: GrowthCapability[];
  onNewTask: (defaults?: GrowthTaskDefaults) => void;
  onChanged: () => void;
}

function useEntry({ capabilities, domains, onNewTask, onChanged }: Props) {
  const { t } = useT();
  const toast = useToast();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const groups = useMemo(() => capabilityGroupsByDomain(capabilities, domains), [capabilities, domains]);
  // A new edit while saving belongs to the next task. Cancelling the form keeps the draft.
  const clear = () => setDraft(current => current === draft ? null : current);
  const submit = async (notify: boolean) => {
    const title = draft?.title.trim();
    if (!draft || !title || busy) return;
    setBusy(true);
    try {
      await window.desktop.addGrowthTask({
        title,
        scheduledDate: draft.date || null,
        dueDate: draft.date || null,
        capabilityId: draft.capabilityId ? Number(draft.capabilityId) : null,
      });
      clear();
      onChanged();
      if (notify) toast(t["growth.tasks.createdToast"].replace("{title}", title), "success");
    } catch {
      toast(t["common.saveFailed"], "error");
    } finally {
      setBusy(false);
    }
  };
  return { draft, setDraft, busy, groups, submit, onNewTask, clear };
}

const Entry = createContext<ReturnType<typeof useEntry> | null>(null);

// Keep edits local to the entry controls so typing doesn't rerender the lists or diary.
export function GrowthTaskEntryProvider(props: Props) {
  const entry = useEntry(props);
  return <Entry.Provider value={entry}>{props.children}</Entry.Provider>;
}

export default function GrowthTaskQuickAdd({
  date, details = false, filtered = false,
}: { date: string; details?: boolean; filtered?: boolean }) {
  const { t } = useT();
  const { quickCapture, setQuickCapture } = useGrowth();
  const { draft, setDraft, busy, groups, submit, onNewTask, clear } = useContext(Entry)!;
  const input = useRef<HTMLInputElement>(null);
  const [measure, size] = useElementSize<HTMLDivElement>({ measureOnMount: true });
  const [focused, setFocused] = useState(false);
  const value = draft ?? { title: "", date, capabilityId: "" };
  const update = (patch: Partial<Draft>) => {
    const next = { ...value, ...patch };
    setDraft(!next.title && next.date === date && !next.capabilityId ? null : next);
  };
  const hint = value.date && value.date !== dateKey(new Date())
    ? t["growth.tasks.calendar.addForDay"].replace("{date}", shortDateKey(value.date) || value.date)
    : t["growth.tasks.quickAdd"];
  // Never silently redate a partly typed task when switching day or view.
  const showDetails = (details && (focused || !!value.title)) || value.date !== date || !!value.capabilityId;

  // Keep the action in row one. A narrow inspector can stack the two fields
  // without shrinking either the task title or the date below a readable width.
  const inline = showDetails && size.width >= 576;

  useEffect(() => {
    if (!quickCapture || !input.current || input.current.closest("[inert]")) return;
    input.current.focus();
    if (document.activeElement === input.current) setQuickCapture(false);
  });

  return (
    <div
      ref={measure}
      className={`grid min-w-0 shrink-0 items-center gap-2 ${details ? "min-h-10" : ""} ${
        inline ? taskInlineFields : "grid-cols-[minmax(0,1fr)_auto]"
      }`}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget) && !document.querySelector("[data-menu-root]")) {
          setFocused(false);
        }
      }}
    >
      <Input
        ref={input}
        className="min-w-0 w-full"
        onFocus={() => setFocused(true)}
        value={value.title}
        aria-busy={busy}
        aria-label={hint}
        placeholder={hint}
        onChange={event => update({ title: event.target.value })}
        onKeyDown={event => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            void submit(filtered || value.date !== date);
          }
        }}
      />
      {showDetails && (
        <div
          className={inline ? "contents" : `col-span-full row-start-2 grid min-w-0 gap-2 ${
            size.width < 272 ? "grid-cols-1" : "grid-cols-[152px_minmax(0,1fr)]"
          }`}
        >
          <DateField value={value.date} onChange={date => update({ date })} />
          <SelectButton
            value={value.capabilityId}
            cascade
            groups={groups}
            emptyLabel={t["growth.tasks.capabilityNone"]}
            placeholder={t["growth.tasks.capability"]}
            onChange={capabilityId => update({ capabilityId })}
            className="min-w-0 w-full"
          />
        </div>
      )}
      <Button
        variant="ghost"
        size="icon-sm"
        disabled={busy}
        title={t["growth.tasks.quickAddMore"]}
        onClick={() => onNewTask({
          title: value.title,
          date: value.date,
          capabilityId: value.capabilityId ? Number(value.capabilityId) : null,
          onCreated: clear,
        })}
      >
        <Plus size={16} />
      </Button>
    </div>
  );
}
