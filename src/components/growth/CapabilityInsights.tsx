import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useT } from "../../i18n";
import { dateKey, parseDateKey } from "../../lib/dates";
import type { GrowthInsight as Insight } from "../../shared/models";
import Button from "../Button";
import ConfirmDialog from "../ConfirmDialog";
import DateField from "../DateField";
import { Textarea } from "../Input";
import { useContextMenu } from "../../lib/useContextMenu";
import Modal from "../Modal";
import GrowthSectionHeading from "./GrowthSectionHeading";


export function insightLabel(row: Insight) {
  return row.title || row.body.trim().split("\n", 1)[0].slice(0, 100);
}

interface Props {
  entries: Insight[];
  editing: Insight | null;
  onEdit: (row: Insight | null) => void;
  onSave: (entries: Insight[]) => Promise<boolean>;
}

export default function CapabilityInsights({ entries, editing, onEdit, onSave }: Props) {
  const { t } = useT();
  const { onContextMenu } = useContextMenu();
  const [seed] = useState(() => Math.random());
  const [offset, setOffset] = useState(0);
  const pinned = entries.filter(row => row.pinned);
  const pool = pinned.length ? pinned : entries.slice(1);
  const pick = pool[Math.floor(seed * pool.length)];
  const latest = entries.find(row => row !== pick);
  const order = [pick, latest, ...entries.filter(row => row !== pick && row !== latest)].filter((item): item is Insight => item !== undefined);
  const [all, setAll] = useState(false);
  const [remove, setRemove] = useState<Insight | null>(null);
  const [busy, setBusy] = useState(false);
  const persist = async (rows: Insight[]) => {
    if (busy) return false;
    setBusy(true);
    try {
      rows.sort((a, b) => b.date.localeCompare(a.date));
      return await onSave(rows);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section>
      <GrowthSectionHeading title={t["growth.insights"]} count={entries.length}>
        {!all && entries.length > 2 && (
          <Button variant="ghost" size="xs" onClick={() => setOffset((offset + 2) % entries.length)}>
            {t["growth.insightShuffle"]}
          </Button>
        )}
        <Button variant="ghost" size="xs" onClick={() => onEdit({
          id: crypto.randomUUID(), date: dateKey(new Date()), title: "", body: "",
        })}>
          <Plus size={14} />{t["growth.insightNew"]}
        </Button>
      </GrowthSectionHeading>
      {!entries.length && <p className="text-caption text-muted">{t["growth.insightHint"]}</p>}
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,max(248px,45%)),1fr))]">
        {(all ? entries : order.slice(0, 2).map((_, i) => order[(i + offset) % order.length])).map(row => (
          <article
            key={row.id} role="button" tabIndex={0}
            className="flex min-w-0 cursor-pointer flex-col rounded-card border border-tint/[0.06] bg-[var(--c-card)] px-5 py-4 transition-colors first:bg-[var(--accent-muted)] hover:border-strong"
            onClick={() => onEdit(row)}
            onKeyDown={event => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              onEdit(row);
            }}
            onContextMenu={event => onContextMenu(event, [
              { label: row.pinned ? t["growth.insightUnpin"] : t["growth.insightPin"],
                onClick: () => { setOffset(0); void persist(entries.map(item => item === row ? { ...row, pinned: !row.pinned } : item)); } },
              { label: t["menu.delete"], icon: <Trash2 size={14} />, danger: true, onClick: () => setRemove(row) },
            ])}
          >
            <span aria-hidden className="h-6 font-serif text-5xl leading-none text-[var(--accent-text)] opacity-60">“</span>
            <p className="mt-1 line-clamp-4 whitespace-pre-wrap break-words font-serif text-[16px] leading-relaxed text-primary">{row.body}</p>
            <div className="mt-auto flex items-baseline justify-between gap-2 pt-4 text-caption text-tertiary">
              <span className="truncate">{row.pinned ? t["growth.insightPinned"] : row.title || (row === entries[0] ? t["growth.insightLatest"] : "")}</span>
              <time className="shrink-0 tabular-nums">{row.date}</time>
            </div>
          </article>
        ))}
      </div>
      {entries.length > 2 && (
        <Button variant="ghost" size="xs" className="mt-2" onClick={() => setAll(!all)}>
          {all ? t["growth.insightLess"] : t["growth.insightAll"]}
        </Button>
      )}
      {editing && <InsightEditor key={editing.id} initial={editing} busy={busy}
        existing={entries.some(row => row.id === editing.id)}
        onClose={() => onEdit(null)}
        onSave={async row => {
          const rows = entries.some(item => item.id === row.id)
            ? entries.map(item => item.id === row.id ? row : item)
            : [row, ...entries];
          if (await persist(rows)) { setOffset(0); onEdit(null); }
        }}
      />}
      <ConfirmDialog open={!!remove} message={t["growth.insightDelete"]}
        onClose={() => setRemove(null)}
        onConfirm={async () => {
          if (remove && await persist(entries.filter(row => row.id !== remove.id))) setRemove(null);
        }}
      />
    </section>
  );
}

function InsightEditor({ initial, existing, busy, onClose, onSave }: {
  initial: Insight;
  existing: boolean;
  busy: boolean;
  onClose: () => void;
  onSave: (row: Insight) => Promise<void>;
}) {
  const { t } = useT();
  const [draft, setDraft] = useState(initial);
  const [discard, setDiscard] = useState(false);
  const dirty = draft.title !== initial.title || draft.body !== initial.body || draft.date !== initial.date;
  const close = () => {
    if (!busy) dirty ? setDiscard(true) : onClose();
  };
  return (
    <>
      <Modal open size="md" title={existing ? t["growth.insights"] : t["growth.insightNew"]} onClose={close}
        footer={<>
          <Button variant="secondary" disabled={busy} onClick={close}>{t["growth.cancel"]}</Button>
          <Button disabled={busy || !dirty || !draft.body.trim() || !parseDateKey(draft.date)}
            onClick={() => onSave({ ...draft, title: draft.title.trim() })}>{t["growth.save"]}</Button>
        </>}>
        <div className="space-y-3 p-4">
          {draft.title && <p className="font-medium text-secondary">{draft.title}</p>}
          <DateField value={draft.date} onChange={date => setDraft({ ...draft, date })} />
          <Textarea autoFocus className="w-full" rows={7} value={draft.body}
            placeholder={t["growth.insightHint"]} onChange={e => setDraft({ ...draft, body: e.target.value })} />
        </div>
      </Modal>
      <ConfirmDialog open={discard} title={t["growth.cardEditorDiscardTitle"]}
        message={t["growth.insightDiscard"]} confirmLabel={t["growth.cardEditorDiscardConfirm"]}
        onClose={() => setDiscard(false)} onConfirm={onClose} />
    </>
  );
}
