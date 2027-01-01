import { useMemo, useState } from "react";
import { CheckSquare } from "lucide-react";
import Badge from "../Badge";
import ObjectInfoDialog, { ObjectFacts, ObjectFieldGrid } from "../ObjectInfoDialog";
import { SettingBlock } from "../settings/controls";
import Input, { Textarea } from "../Input";
import DateField from "../DateField";
import SelectButton from "../SelectButton";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { useSettings } from "../../lib/settings";
import { defaultTaskDate } from "../../lib/taskDates";
import { parseSqliteTime } from "../../lib/dates";
import { capabilityGroupsByDomain } from "../../lib/capabilityGroups";
import type {
  GrowthCapability,
  GrowthChallenge,
  GrowthDomain,
  GrowthTask,
} from "../../shared/models";

interface Props {
  open: boolean;
  /** null means "create a new task". */
  task: GrowthTask | null;
  defaultCapabilityId: number | null;
  defaultChallengeId: number | null;
  defaultDate?: string;
  defaultTitle?: string;
  /** Current-season challenges plus the task's own (the modal adds the rest). */
  challenges: GrowthChallenge[];
  currentSeasonId: number | null;
  capabilities: GrowthCapability[];
  domains: GrowthDomain[];
  onClose: () => void;
  onSaved: () => void;
}

/**
 * One task: a dated commitment that may practise a capability and may be a step
 * of a challenge. Editing works for open and completed tasks alike; completion
 * itself is a row action (checkbox / right-click menu), never a footer button.
 */
export default function GrowthTaskModal(props: Props) {
  if (!props.open) return null;
  return <TaskForm key={props.task?.uid ?? "new"} {...props} />;
}

function TaskForm({
  task,
  defaultCapabilityId,
  defaultChallengeId,
  defaultDate,
  defaultTitle,
  challenges,
  currentSeasonId,
  capabilities,
  domains,
  onClose,
  onSaved,
}: Props) {
  const { t, lang } = useT();
  const showToast = useToast();
  // Mount one draft per task. An existing undated task must stay undated.
  const { values } = useSettings();
  const initialDate = defaultDate ?? defaultTaskDate(values.task_default_date);
  const initialCapability = task ? task.capability?.id : defaultCapabilityId;
  const initialChallenge = task ? task.challenge?.id : defaultChallengeId;
  const [title, setTitle] = useState(task?.title ?? defaultTitle ?? "");
  const [notes, setNotes] = useState(task?.notes ?? "");
  const [capabilityId, setCapabilityId] = useState(String(initialCapability ?? ""));
  const [challengeId, setChallengeId] = useState(String(initialChallenge ?? ""));
  const [scheduledDate, setScheduledDate] = useState(task ? task.scheduledDate ?? "" : initialDate);
  const [dueDate, setDueDate] = useState(task ? task.dueDate ?? "" : initialDate);
  const [busy, setBusy] = useState(false);

  const groups = useMemo(
    () => capabilityGroupsByDomain(capabilities, domains),
    [capabilities, domains],
  );

  // Only open challenges of the current season (or one that fits the already
  // chosen capability) are offered, plus the task's own link so editing never
  // silently drops it.
  const challengeGroups = useMemo(() => {
    const visible = challenges.filter((challenge) => {
      if (challengeId !== "" && String(challenge.id) === challengeId) return true;
      if (challenge.status !== "open") return false;
      if (currentSeasonId !== null && challenge.seasonId !== currentSeasonId) return false;
      if (
        capabilityId !== "" &&
        challenge.capabilityId !== null &&
        String(challenge.capabilityId) !== capabilityId
      ) {
        return false;
      }
      return true;
    });
    const bySeason = new Map<string, { value: string; label: string }[]>();
    for (const challenge of visible) {
      const label = challenge.seasonTitle;
      const rows = bySeason.get(label) ?? [];
      rows.push({ value: String(challenge.id), label: challenge.title });
      bySeason.set(label, rows);
    }
    return [...bySeason.entries()].map(([label, options]) => ({ label, options }));
  }, [challenges, capabilityId, challengeId, currentSeasonId]);

  const applyChallenge = (next: string) => {
    setChallengeId(next);
    const challenge = challenges.find((row) => String(row.id) === next);
    // The challenge owns the capability: picking one fills the anchor.
    if (challenge && challenge.capabilityId !== null) {
      setCapabilityId(String(challenge.capabilityId));
    }
  };

  const applyCapability = (next: string) => {
    setCapabilityId(next);
    if (next === "") {
      setChallengeId("");
      return;
    }
    const challenge = challenges.find((row) => String(row.id) === challengeId);
    if (challenge && challenge.capabilityId !== null && String(challenge.capabilityId) !== next) {
      setChallengeId("");
    }
  };

  // Start and end are a pair: setting one fills the other only while it is
  // empty; clearing either clears both; an inverted pair is clamped.
  const applyStartDate = (next: string) => {
    if (!next) {
      setScheduledDate("");
      setDueDate("");
      return;
    }
    setScheduledDate(next);
    setDueDate((current) => (!current ? next : current < next ? next : current));
  };

  const applyDueDate = (next: string) => {
    if (!next) {
      setScheduledDate("");
      setDueDate("");
      return;
    }
    setDueDate(next);
    setScheduledDate((current) => (!current ? next : next < current ? next : current));
  };

  const save = async () => {
    if (busy || !title.trim()) return;
    setBusy(true);
    try {
      const payloadDates = {
        scheduledDate: scheduledDate || null,
        dueDate: dueDate || null,
      };
      const payloadLinks = {
        capabilityId: capabilityId ? Number(capabilityId) : null,
        challengeId: challengeId ? Number(challengeId) : null,
      };
      if (task) {
        await window.desktop.updateGrowthTask(task.id, {
          ...(notes !== task.notes ? { notes, expectedNotes: task.notes } : {}),
          title,
          ...payloadLinks,
          ...payloadDates,
        });
      } else {
        await window.desktop.addGrowthTask({
          notes,
          title,
          ...payloadLinks,
          ...payloadDates,
        });
      }
      onSaved();
      onClose();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes("GROWTH_LINK_CAPABILITY")) {
        showToast(t["growth.linkCapabilityMismatch"], "error");
      } else {
        showToast(t["common.saveFailed"], "error");
      }
    } finally {
      setBusy(false);
    }
  };

  const created = parseSqliteTime(task?.createdAt);
  const finished = parseSqliteTime(task?.completedAt);
  const dirty = !task || title !== task.title || notes !== task.notes ||
    scheduledDate !== (task.scheduledDate ?? "") || dueDate !== (task.dueDate ?? "") ||
    capabilityId !== String(task.capability?.id ?? "") || challengeId !== String(task.challenge?.id ?? "");
  return (
    <ObjectInfoDialog kind="task" date={task?.createdAt} creating={!task} title={t[task ? "properties.task" : "growth.tasks.new"]} subjectName={title || task?.title} icon={CheckSquare}
      target={task ? { ref: { kind: "task", uid: task.uid } } : undefined}
      close={onClose} busy={busy} invalid={!title.trim()} dirty={dirty} save={save}
      address={
        <SettingBlock label={<span className="flex items-center gap-2">
          {t["growth.tasks.title"]}
          {task && <Badge variant="outline">{t[task.completedAt ? "growth.tasks.completed" : "growth.tasks.open"]}</Badge>}
        </span>}>
          <Input className="w-full" autoFocus value={title} aria-label={t["growth.tasks.title"]}
            placeholder={t["growth.tasks.titlePlaceholder"]} onChange={event => setTitle(event.target.value)} />
        </SettingBlock>
      }>
      <div>
        <ObjectFieldGrid>
          <SettingBlock label={t["growth.tasks.start"]}>
            <DateField className="w-full" value={scheduledDate} onChange={applyStartDate} />
          </SettingBlock>
          <SettingBlock label={t["growth.tasks.due"]}>
            <DateField className="w-full" value={dueDate} onChange={applyDueDate} />
          </SettingBlock>
          <SettingBlock label={t["growth.tasks.capability"]}>
            <SelectButton
              value={capabilityId}
              cascade
              groups={groups}
              emptyLabel={t["growth.tasks.capabilityNone"]}
              onChange={applyCapability}
              className="w-full"
              placeholder={t["growth.tasks.capabilityNone"]}
            />
          </SettingBlock>
          <SettingBlock label={t["growth.tasks.challenge"]}>
            <SelectButton
              value={challengeId}
              cascade
              groups={challengeGroups}
              emptyLabel={t["growth.tasks.challengeNone"]}
              onChange={applyChallenge}
              className="w-full"
              placeholder={t["growth.tasks.challengeNone"]}
            />
          </SettingBlock>
        </ObjectFieldGrid>

        <SettingBlock label={t["growth.notes"]}>
          <Textarea className="block w-full" rows={3} value={notes} aria-label={t["growth.notes"]}
            onChange={event => setNotes(event.target.value)} />
        </SettingBlock>
      </div>
      {task && <ObjectFacts title={t["growth.tasks.info"]} summary={created == null ? undefined : `${t["properties.created"]} · ${new Date(created).toLocaleDateString(lang)}`} facts={[
        [t["properties.created"], created == null ? "—" : new Date(created).toLocaleString(lang)],
        [t["growth.tasks.finished"], finished == null ? "—" : new Date(finished).toLocaleString(lang)],
      ]} />}
    </ObjectInfoDialog>
  );
}
