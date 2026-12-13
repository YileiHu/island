import { useEffect, useMemo, useState } from "react";
import Modal from "../Modal";
import Button from "../Button";
import Input from "../Input";
import SelectButton from "../SelectButton";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { monthLabel } from "../../lib/dates";
import type { GrowthChronicleEntry } from "../../shared/models";

interface Props {
  open: boolean;
  /** Existing moment; null means a new one. */
  entry: GrowthChronicleEntry | null;
  /** The year the moment belongs to, also the year of the month picker. */
  year: number;
  defaultMonth?: string;
  onClose: () => void;
  onSaved: () => void;
}

/** One month-level moment, added and edited through a small form. */
export default function GrowthChronicleEntryModal({
  open,
  entry,
  year,
  defaultMonth,
  onClose,
  onSaved,
}: Props) {
  const { t, lang } = useT();
  const showToast = useToast();
  const [text, setText] = useState("");
  const [month, setMonth] = useState("01");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const now = new Date();
    // Current year: default to the current month. Past years: December, the
    // year-end slot these memories usually belong to.
    const fallback = year === now.getFullYear() ? now.getMonth() + 1 : 12;
    setText(entry?.text ?? "");
    setMonth(entry ? entry.month.slice(5, 7) : defaultMonth ?? String(fallback).padStart(2, "0"));
    setBusy(false);
  }, [open, entry, year, defaultMonth]);

  const monthOptions = useMemo(
    () =>
      Array.from({ length: 12 }, (_, index) => {
        const value = String(index + 1).padStart(2, "0");
        return { value, label: monthLabel(`${year}-${value}`, lang, "short") };
      }),
    [year, lang],
  );

  const save = async () => {
    if (busy) return;
    const clean = text.trim();
    if (!clean) return;
    setBusy(true);
    try {
      const input = { month: `${year}-${month}`, text: clean };
      if (entry) {
        await window.desktop.updateGrowthChronicleEntry(entry.id, input);
      } else {
        await window.desktop.createGrowthChronicleEntry(input);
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
      title={`${year} · ${
        entry ? t["growth.chronicle.editEntry"] : t["growth.chronicle.newEntry"]
      }`}
      size="sm"
      closeOnBackdrop={false}
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            {t["growth.cancel"]}
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={busy || !text.trim()}
            onClick={() => void save()}
          >
            {t["growth.save"]}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <label className="block space-y-1">
          <span className="block text-caption text-muted">
            {t["growth.chronicle.entryText"]}
          </span>
          <Input
            className="w-full"
            autoFocus
            value={text}
            placeholder={t["growth.chronicle.entryPlaceholder"]}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void save();
              }
            }}
          />
        </label>

        <label className="block space-y-1">
          <span className="block text-caption text-muted">
            {t["growth.chronicle.entryMonth"]}
          </span>
          <SelectButton
            className="w-full"
            value={month}
            options={monthOptions}
            onChange={setMonth}
          />
        </label>
      </div>
    </Modal>
  );
}
