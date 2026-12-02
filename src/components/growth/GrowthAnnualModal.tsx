import { useEffect, useState } from "react";
import Modal from "../Modal";
import Button from "../Button";
import { Textarea } from "../Input";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import type { GrowthAnnualNote } from "../../shared/models";

interface Props {
  open: boolean;
  /** Existing summary for the opened year; null means a blank one. */
  note: GrowthAnnualNote | null;
  year: number;
  onClose: () => void;
  onSaved: () => void;
}

/** The year's one-paragraph summary; a small, rarely used counterpart to moments. */
export default function GrowthAnnualModal({
  open,
  note,
  year,
  onClose,
  onSaved,
}: Props) {
  const { t } = useT();
  const showToast = useToast();
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSummary(note?.summary ?? "");
    setBusy(false);
  }, [open, note, year]);

  const save = async () => {
    if (busy) return;
    // An untouched new summary should not create an empty year row.
    if (!note && !summary.trim()) {
      onClose();
      return;
    }
    setBusy(true);
    try {
      // Clearing an existing summary removes the row instead of leaving an
      // invisible note behind; the summary block is the only delete entry.
      if (note && !summary.trim()) {
        await window.desktop.deleteGrowthAnnualNote(year);
      } else {
        await window.desktop.saveGrowthAnnualNote({ year, summary });
      }
      onSaved();
      onClose();
    } catch {
      showToast(t["common.actionFailed"], "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${year} · ${t["growth.chronicle.yearSummary"]}`}
      size="md"
      closeOnBackdrop={false}
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            {t["growth.cancel"]}
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={busy}
            onClick={() => void save()}
          >
            {t["growth.save"]}
          </Button>
        </>
      }
    >
      <label className="block space-y-1">
        <span className="block text-caption text-muted">
          {t["growth.chronicle.yearSummary"]}
        </span>
        <Textarea
          className="w-full"
          rows={8}
          autoFocus
          value={summary}
          placeholder={t["growth.chronicle.summaryPlaceholder"]}
          onChange={(event) => setSummary(event.target.value)}
        />
      </label>
    </Modal>
  );
}
