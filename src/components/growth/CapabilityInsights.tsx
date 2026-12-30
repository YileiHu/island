import { useState } from "react";
import { ChevronLeft, ChevronRight, Pin, PinOff, Quote, Trash2 } from "lucide-react";
import SectionAddButton from "../SectionAddButton";
import { useT } from "../../i18n";
import type { PaletteColor } from "../../lib/colors";
import { dateKey, parseDateKey } from "../../lib/dates";
import type { GrowthInsight as Insight } from "../../shared/models";
import Button from "../Button";
import ConfirmDialog from "../ConfirmDialog";
import DateField from "../DateField";
import EmptyState from "../EmptyState";
import { Textarea } from "../Input";
import { useContextMenu } from "../../lib/useContextMenu";
import Modal from "../Modal";
import SectionCard from "../SectionCard";
import desk from "../Desk.module.css";
import board from "./ExpeditionBoard.module.css";
import styles from "./CapabilitySurvey.module.css";

export function insightLabel(row: Insight) {
  return row.body.trim().split("\n", 1)[0].slice(0, 100) || row.date;
}

interface Props {
  palette: PaletteColor;
  entries: Insight[];
  editing: Insight | null;
  onEdit: (row: Insight | null) => void;
  onSave: (entries: Insight[], expected?: Insight[]) => Promise<boolean>;
}

export default function CapabilityInsights({ palette, entries, editing, onEdit, onSave }: Props) {
  const { t } = useT();
  const { onContextMenu } = useContextMenu();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const order = [...entries.filter(row => row.pinned), ...entries.filter(row => !row.pinned)];
  const index = Math.max(0, order.findIndex(row => row.id === selectedId));
  const row = order[index];
  const canFlip = order.length > 1;
  const flip = (step: number) => {
    if (canFlip) setSelectedId(order[(index + step + order.length) % order.length].id);
  };
  const [remove, setRemove] = useState<Insight | null>(null);
  const [busy, setBusy] = useState(false);
  const persist = async (rows: Insight[], expected?: Insight[]) => {
    if (busy) return false;
    setBusy(true);
    try {
      rows.sort((a, b) => b.date.localeCompare(a.date));
      return await onSave(rows, expected);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className={`${desk.stock} ${board.memo} ${styles.insight} relative`}>
      <SectionCard
        icon={Quote}
        title={t["growth.insights"]}
        count={canFlip ? `${index + 1} / ${order.length}` : order.length}
        tintColor={{ ...palette, tint: palette.bg }}
        tintScope="full"
        bodyClassName="p-2"
        headerActions={(
          <>
            {canFlip && (
              <>
                <Button variant="ghost" size="icon-xs" title={t["growth.insightPrevious"]}
                  aria-label={t["growth.insightPrevious"]} onClick={() => flip(-1)}>
                  <ChevronLeft size={14} />
                </Button>
                <Button variant="ghost" size="icon-xs" title={t["growth.insightNext"]}
                  aria-label={t["growth.insightNext"]} onClick={() => flip(1)}>
                  <ChevronRight size={14} />
                </Button>
              </>
            )}
            <SectionAddButton label={t["growth.insightNew"]} onClick={() => onEdit({
                id: crypto.randomUUID(), date: dateKey(new Date()), body: "",
            })} />
          </>
        )}
      >
        {!row ? <EmptyState size="card" text={t["growth.insightHint"]} /> : (
          <article
            role="button"
            tabIndex={0}
            aria-live="polite"
            aria-atomic="true"
            data-state-layer
            className="flex h-40 min-w-0 cursor-pointer flex-col gap-2 rounded-control px-2 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current"
            style={{ color: palette.name }}
            onClick={() => onEdit(row)}
            onKeyDown={event => {
              if (canFlip && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
                event.preventDefault();
                event.stopPropagation();
                flip(event.key === "ArrowLeft" ? -1 : 1);
                return;
              }
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              onEdit(row);
            }}
            onContextMenu={event => onContextMenu(event, [
              { label: row.pinned ? t["growth.insightUnpin"] : t["growth.insightPin"],
                icon: row.pinned ? <PinOff size={14} /> : <Pin size={14} />,
                onClick: () => {
                  setSelectedId(row.id);
                  void persist(entries.map(item => item === row ? { ...row, pinned: !row.pinned } : item));
                } },
              { label: t["menu.delete"], icon: <Trash2 size={14} />, danger: true, onClick: () => setRemove(row) },
            ])}
          >
            <p className="my-auto line-clamp-4 whitespace-pre-wrap break-words text-[16px] font-medium leading-relaxed text-primary">{row.body}</p>
            <div className="flex items-center gap-2 text-caption">
              {row.pinned && <Pin aria-hidden size={13} className="shrink-0" />}
              {row.pinned ? t["growth.insightPinned"] : row === entries[0] ? t["growth.insightLatest"] : null}
              <time dateTime={row.date} className="ml-auto shrink-0 tabular-nums text-secondary">{row.date}</time>
            </div>
          </article>
        )}
      </SectionCard>
      {editing && <InsightEditor key={editing.id} initial={editing} entries={entries} busy={busy}
        existing={entries.some(row => row.id === editing.id)}
        onClose={() => onEdit(null)}
        onSave={async (row, expected) => {
          const rows = entries.some(item => item.id === row.id)
            ? entries.map(item => item.id === row.id ? row : item)
            : [row, ...entries];
          if (await persist(rows, expected)) { setSelectedId(row.id); onEdit(null); }
        }}
      />}
      <ConfirmDialog open={!!remove} message={t["growth.insightDelete"]}
        onClose={() => setRemove(null)}
        onConfirm={async () => {
          if (remove && await persist(entries.filter(item => item.id !== remove.id))) {
            setSelectedId(order[index + 1]?.id ?? order[index - 1]?.id ?? null);
            setRemove(null);
          }
        }}
      />
    </section>
  );
}

function InsightEditor({ entries, initial, existing, busy, onClose, onSave }: {
  entries: Insight[];
  initial: Insight;
  existing: boolean;
  busy: boolean;
  onClose: () => void;
  onSave: (row: Insight, expected: Insight[]) => Promise<void>;
}) {
  const { t } = useT();
  const [expected] = useState(entries);
  const [draft, setDraft] = useState(initial);
  const [discard, setDiscard] = useState(false);
  const dirty = draft.body !== initial.body || draft.date !== initial.date;
  const canSave = !busy && dirty && !!draft.body.trim() && !!parseDateKey(draft.date);
  const save = () => {
    if (canSave) void onSave(draft, expected);
  };
  const close = () => {
    if (!busy) dirty ? setDiscard(true) : onClose();
  };
  return (
    <>
      <Modal open size="md" position="center" icon={Quote} title={existing ? t["growth.insights"] : t["growth.insightNew"]} onClose={close}
        footer={<>
          <div className="mr-auto w-44" role="group" aria-label={t["growth.artifactDate"]} inert={busy}>
            <DateField value={draft.date} onChange={date => setDraft({ ...draft, date })} />
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" disabled={busy} onClick={close}>{t["growth.cancel"]}</Button>
            <Button variant="primary" size="sm" disabled={!canSave} onClick={save}>{t["growth.save"]}</Button>
          </div>
        </>}>
        <div className="space-y-2">
          <Textarea autoFocus className="block w-full resize-none" rows={4} value={draft.body}
            aria-label={t["growth.insights"]} placeholder={t["growth.insightHint"]}
            onChange={event => setDraft({ ...draft, body: event.target.value })}
            onKeyDown={event => {
              if (!event.nativeEvent.isComposing && event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                event.stopPropagation();
                save();
              }
            }} />
        </div>
      </Modal>
      <ConfirmDialog open={discard} title={t["growth.cardEditorDiscardTitle"]}
        message={t["growth.insightDiscard"]} confirmLabel={t["growth.cardEditorDiscardConfirm"]}
        onClose={() => setDiscard(false)} onConfirm={onClose} />
    </>
  );
}
