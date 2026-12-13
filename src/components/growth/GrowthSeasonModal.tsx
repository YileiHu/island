import { useEffect, useState } from "react";
import { Flag } from "lucide-react";
import Modal from "../Modal";
import Button from "../Button";
import Badge from "../Badge";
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

/**
 * The one season dialog. Seasons are placed by the calendar — one per quarter —
 * so there is no start date to pick and no "new season" form: this renames the
 * season and, while it is still running, settles it. Settlement shares the
 * surface because it is the last thing you do with a season: the name, the
 * reflection and the frozen rank belong to the same moment.
 */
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

  const settled = season !== null && season.closedAt !== null;
  const dates = season ? shortDateRange(season.startDate, season.endDate) : null;
  const cleanTitle = title.trim();

  const saveTitle = async (target: GrowthSeason) => {
    if (!cleanTitle || cleanTitle === target.title) return;
    await window.desktop.updateGrowthSeason(target.id, { title: cleanTitle });
  };

  const save = async () => {
    if (busy || !season || !cleanTitle) return;
    setBusy(true);
    try {
      await saveTitle(season);
      onSaved();
      onClose();
    } catch {
      showToast(t["common.actionFailed"], "error");
    } finally {
      setBusy(false);
    }
  };

  const settle = async () => {
    if (busy || !season) return;
    setBusy(true);
    try {
      // The rename belongs to the same gesture: settling must not drop an edit.
      await saveTitle(season);
      await window.desktop.closeGrowthSeason(season.id, outcome);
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
          {!settled && (
            // Settlement sits alone on the left: it is the one irreversible
            // action here, and it should not be the neighbour of "save".
            <Button
              variant="ghost"
              size="sm"
              className="mr-auto"
              disabled={busy}
              onClick={() => void settle()}
            >
              <Flag size={13} />
              {t["growth.seasonClose"]}
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={onClose}>
            {settled ? t["common.close"] : t["growth.cancel"]}
          </Button>
          {!settled && (
            <Button
              variant="primary"
              size="sm"
              disabled={busy || !cleanTitle}
              onClick={() => void save()}
            >
              {t["growth.save"]}
            </Button>
          )}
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
          <div className="flex items-center justify-between gap-3">
            <span className="text-caption text-muted">{t["growth.seasonOutcome"]}</span>
            {settled && <Badge variant="outline">{t["growth.seasonClosed"]}</Badge>}
          </div>
          {settled ? (
            <p className="whitespace-pre-wrap text-body leading-relaxed text-secondary">
              {season?.outcome.trim() || t["growth.seasonOutcomeEmpty"]}
            </p>
          ) : (
            <Textarea
              className="w-full"
              rows={4}
              value={outcome}
              placeholder={t["growth.seasonOutcomePlaceholder"]}
              onChange={(event) => setOutcome(event.target.value)}
            />
          )}
        </section>
      </div>
    </Modal>
  );
}
