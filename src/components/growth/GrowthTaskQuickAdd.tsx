import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CornerDownLeft, Link2, Plus } from "lucide-react";
import Button from "../Button";
import Collapse from "../Collapse";
import DateField from "../DateField";
import Input from "../Input";
import SelectButton from "../SelectButton";
import Spinner from "../Spinner";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { shortcutTitle } from "../../lib/useShortcuts";
import { capabilityGroupsByDomain } from "../../lib/capabilityGroups";
import { dateKey, shortDateKey } from "../../lib/dates";
import type { GrowthCapability, GrowthDomain } from "../../shared/models";
import type { GrowthTaskDefaults } from "./types";
import { useGrowth } from "./GrowthProvider";
import { taskInlineFields } from "./taskDrawerLayout";
import styles from "./GrowthTaskDrawer.module.css";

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

// The back wire disappears just as it meets the top of the slip.
const clipWire = "M2 7V6a5.5 5.5 0 0 1 11 0v17a4 4 0 0 1-8 0V10a2.5 2.5 0 0 1 5 0v10";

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
  const [focused, setFocused] = useState(false);
  const value = draft ?? { title: "", date, capabilityId: "" };
  const update = (patch: Partial<Draft>) => {
    const next = { ...value, ...patch };
    setDraft(!next.title && next.date === date && !next.capabilityId ? null : next);
  };
  const hint = value.date && value.date !== dateKey(new Date())
    ? t["growth.tasks.calendar.addForDay"].replace("{date}", shortDateKey(value.date) || value.date)
    : t["growth.tasks.quickAdd"];
  const hasTitle = !!value.title.trim();
  // Keep an explicit date or link visible even when switching to another day or view.
  const showDetails = (details && (focused || hasTitle)) || value.date !== date || !!value.capabilityId;
  const choose = (patch: Partial<Draft>) => {
    update(patch);
    input.current?.focus();
  };
  const save = () => {
    input.current?.focus();
    void submit(filtered || value.date !== date);
  };

  useEffect(() => {
    if (!quickCapture || !input.current || input.current.closest("[inert]")) return;
    input.current.focus();
    if (document.activeElement === input.current) setQuickCapture(false);
  });

  return (
    <div
      className={`${styles.slip} grid min-w-0 shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2`}
      onBlur={event => {
        const next = event.relatedTarget;
        if (next instanceof Element && event.currentTarget.contains(next)) return;
        // Only our own open pickers can take focus into a menu portal. The calendar
        // also replaces the focused cell when drilling into a year or month.
        const picker = event.currentTarget.querySelector('[aria-expanded="true"]');
        if (picker && next instanceof Element && next.closest("[data-menu-root]")) return;
        if (!next && picker?.getAttribute("aria-haspopup") === "dialog") return;
        setFocused(false);
      }}
    >
      <svg aria-hidden focusable="false" className={styles.clip} viewBox="0 -1 15 30" fill="none" strokeLinecap="round">
        <path d={clipWire} stroke="var(--aged)" strokeWidth="2.3" />
        <path d={clipWire} stroke="var(--metal)" strokeWidth="1.5" />
        <path d={clipWire} stroke="var(--glint)" strokeWidth=".65" transform="translate(-.3 -.28)" />
      </svg>
      <div className={`${styles.slipLine} relative col-start-1 row-start-1 min-w-0`}>
        <Input
          ref={input}
          className={`${styles.slipTitle} block w-full ${hasTitle ? "pr-10" : ""}`}
          onFocus={() => setFocused(true)}
          value={value.title}
          aria-busy={busy}
          aria-label={hint}
          placeholder={hint}
          onChange={event => update({ title: event.target.value })}
          onKeyDown={event => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (!event.repeat) save();
          }}
        />
      </div>
      <Collapse open={showDetails} unmountOnExit className="col-span-full row-start-2 min-w-0">
        <div className={`${styles.slipFields} ${taskInlineFields}`}>
          <DateField
            value={value.date}
            placeholder={t["growth.tasks.group.undated"]}
            onChange={date => choose({ date })}
          />
          <div className={`${styles.slipLink} relative flex min-w-0 items-center`}>
            <Link2 aria-hidden size={14} className="pointer-events-none absolute left-3 z-[1]" />
            <SelectButton
              value={value.capabilityId}
              keyboard
              cascade
              groups={groups}
              emptyLabel={value.capabilityId ? t["growth.tasks.capabilityNone"] : undefined}
              placeholder={t["growth.tasks.capability"]}
              onChange={capabilityId => choose({ capabilityId })}
              className="min-w-0 w-full"
            />
          </div>
        </div>
      </Collapse>
      {hasTitle && (
        <Button
          variant="plain"
          size="icon-sm"
          className="relative col-start-1 row-start-1 mr-1 justify-self-end"
          title={shortcutTitle(t["common.save"], "Enter")}
          aria-label={t["common.save"]}
          disabled={busy}
          onClick={save}
        >
          {busy ? <Spinner /> : <CornerDownLeft size={16} />}
        </Button>
      )}
      <Button
        variant="ghost"
        size="icon-sm"
        className={`${styles.pinButton} col-start-2 row-start-1`}
        disabled={busy}
        title={t["growth.tasks.quickAddMore"]}
        onClick={() => onNewTask({
          title: value.title,
          date: value.date,
          capabilityId: value.capabilityId ? Number(value.capabilityId) : null,
          onCreated: clear,
        })}
      >
        <span aria-hidden className={styles.pin}><Plus size={16} /></span>
      </Button>
    </div>
  );
}
