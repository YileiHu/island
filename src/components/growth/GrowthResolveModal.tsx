import { useObjectActions } from "../../lib/useObjectActions";
import { useEffect, useState } from "react";
import Modal from "../Modal";
import Button from "../Button";
import { Textarea } from "../Input";
import SegmentedToggle from "../SegmentedToggle";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import type { GrowthChallenge, GrowthResolveResult } from "../../shared/models";

interface Props {
  open: boolean;
  challenge: GrowthChallenge | null;
  onClose: () => void;
  onResolved: (result: GrowthResolveResult) => void;
}

type Outcome = "passed" | "failed" | "abandoned";

export default function GrowthResolveModal({ open, challenge, onClose, onResolved }: Props) {
  const { t } = useT();
  const { records } = useObjectActions();
  const showToast = useToast();
  const [outcome, setOutcome] = useState<Outcome>("passed");
  const [reflection, setReflection] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setOutcome("passed");
    setReflection(challenge?.reflection ?? "");
  }, [open, challenge?.id, challenge?.reflection]);

  const submit = async () => {
    if (!challenge || busy) return;
    setBusy(true);
    try {
      const result = await window.desktop.resolveGrowthChallenge(challenge.id, {
        status: outcome,
        reflection,
      });
      onResolved(result);
      records.openChallenge(result.challenge);
      onClose();
    } catch (error) {
      if (error instanceof Error && error.message.includes("GROWTH_CHALLENGE_SEASON_REQUIRED")) {
        showToast(t["growth.challengeSeasonRequired"], "error");
      } else {
        showToast(t["common.actionFailed"], "error");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        challenge
          ? t["growth.resolveTitle"].replace("{name}", challenge.title)
          : t["growth.challengeResolve"]
      }
      size="md"
      position="center"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            {t["growth.cancel"]}
          </Button>
          <Button variant="primary" size="sm" disabled={busy} onClick={() => void submit()}>
            {t["growth.challengeResolve"]}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="space-y-1.5">
          <span className="block text-caption text-muted">{t["growth.challengeResult"]}</span>
          <SegmentedToggle
            value={outcome}
            options={[
              { value: "passed", label: t["growth.challengePass"] },
              { value: "failed", label: t["growth.challengeFail"] },
              { value: "abandoned", label: t["growth.challengeAbandon"] },
            ]}
            onChange={setOutcome}
            stretch
            className="w-full"
          />
        </div>

        <label className="block space-y-1">
          <span className="block text-caption text-muted">{t["growth.challengeReflection"]}</span>
          <Textarea
            className="w-full"
            rows={8}
            value={reflection}
            placeholder={t["growth.challengeReflectionPlaceholder"]}
            onChange={(event) => setReflection(event.target.value)}
          />
        </label>
      </div>
    </Modal>
  );
}
