import { useEffect, useState } from "react";
import Modal from "../Modal";
import Button from "../Button";
import Input, { Textarea } from "../Input";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { shortDateRange } from "../../lib/dates";
import type { GrowthSeason } from "../../shared/models";

interface Props {
  open: boolean;
  /** The season being edited; kept while the dialog animates out. */
  season: GrowthSeason | null;
  onClose: () => void;
  onSaved: () => void;
}

export default function GrowthSeasonModal({ open, season, onClose, onSaved }: Props) {
  const { t } = useT();
  const showToast = useToast();
  const [title, setTitle] = useState("");
  const [outcome, setOutcome] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(season?.title ?? "");
    setOutcome(season?.outcome ?? "");
    setBusy(false);
  }, [open, season?.id, season?.title, season?.outcome]);

  const dates = season && shortDateRange(season.startDate, season.endDate);
  const cleanTitle = title.trim();

  const save = async () => {
    if (busy || !season || !cleanTitle) return;
    setBusy(true);
    try {
      await window.desktop.updateGrowthSeason(season.id, { title: cleanTitle, outcome });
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
      title={t["growth.editSeason"]}
      size="md"
      position="center"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>{t["growth.cancel"]}</Button>
          <Button variant="primary" size="sm" disabled={busy || !cleanTitle} onClick={() => void save()}>
            {t["growth.save"]}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <label className="block space-y-1">
          <span className="block text-caption text-muted">{t["growth.seasonTitle"]}</span>
          <Input
            className="w-full"
            autoFocus
            value={title}
            placeholder={t["growth.seasonTitlePlaceholder"]}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>

        <div className="space-y-1">
          <span className="block text-caption text-muted">{t["growth.seasonPeriod"]}</span>
          <p className="flex flex-wrap items-baseline gap-1.5 text-body tabular-nums text-secondary">
            {dates?.range}
            {dates?.year && <span className="text-caption text-tertiary">{dates.year}</span>}
          </p>
        </div>

        <section className="space-y-2">
          <span className="text-caption text-muted">{t["growth.seasonOutcomeLabel"]}</span>
          <Textarea
            className="w-full"
            rows={4}
            value={outcome}
            placeholder={t["growth.seasonOutcomePlaceholder"]}
            onChange={(event) => setOutcome(event.target.value)}
          />
        </section>
      </div>
    </Modal>
  );
}
