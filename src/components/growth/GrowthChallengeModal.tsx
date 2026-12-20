import { useEffect, useMemo, useState } from "react";
import Modal from "../Modal";
import Button from "../Button";
import Input from "../Input";
import SelectButton from "../SelectButton";
import SegmentedToggle from "../SegmentedToggle";
import { changedGrowthFields } from "../../lib/growth";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { capabilityGroupsByDomain } from "../../lib/capabilityGroups";
import { challengeSeasonPoints } from "../../shared/seasonRank";
import type {
  GrowthCapability,
  GrowthChallenge,
  GrowthDomain,
  GrowthSeason,
} from "../../shared/models";
import { CHALLENGE_LEVEL_HINT_KEYS, LEVEL_VALUE_OPTIONS } from "./labels";

interface Props {
  open: boolean;
  /** null = create */
  challenge: GrowthChallenge | null;
  template?: GrowthChallenge;
  capabilities: GrowthCapability[];
  domains: GrowthDomain[];
  currentSeason: GrowthSeason | null;
  defaultCapabilityId: number | null;
  onClose: () => void;
  onSaved: (challenge: GrowthChallenge) => void;
}

export default function GrowthChallengeModal({
  open,
  challenge,
  template,
  capabilities,
  domains,
  currentSeason,
  defaultCapabilityId,
  onClose,
  onSaved,
}: Props) {
  const { t } = useT();
  const showToast = useToast();
  const [title, setTitle] = useState("");
  const [capabilityId, setCapabilityId] = useState("");
  const [difficulty, setDifficulty] = useState("3");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const source = challenge ?? template;
    setTitle(source?.title ?? "");
    setCapabilityId(
      source?.capabilityId
        ? String(source.capabilityId)
        : defaultCapabilityId !== null
          ? String(defaultCapabilityId)
          : "",
    );
    setDifficulty(source ? String(source.difficultyLevel) : "3");
  }, [open, challenge, template, defaultCapabilityId]);

  // New challenge: suggest "current level + 1" once a capability is picked.
  useEffect(() => {
    if (!open || challenge || template) return;
    const cap = capabilities.find((item) => String(item.id) === capabilityId);
    if (cap) setDifficulty(String(Math.min(6, cap.level + 1)));
  }, [open, challenge, template, capabilityId, capabilities]);

  const capabilityGroups = useMemo(
    () => capabilityGroupsByDomain(capabilities, domains),
    [capabilities, domains],
  );
  const seasonId = currentSeason?.id ?? null;
  const difficultyLevel = Number(difficulty);

  const save = async () => {
    if (busy) return;
    const clean = title.trim();
    if (!clean || (challenge === null && seasonId === null)) return;
    setBusy(true);
    try {
      const content = {
        title: clean,
        difficultyLevel: Number(difficulty),
        capabilityId: capabilityId === "" ? null : Number(capabilityId),
      };
      if (challenge) {
        const patch = changedGrowthFields(challenge, content);
        if (Object.keys(patch).length) onSaved(await window.desktop.updateGrowthChallenge(challenge.id, patch));
      } else {
        if (seasonId === null) return;
        onSaved(await window.desktop.createGrowthChallenge({
          ...content,
          seasonId,
          description: template?.description ?? "",
        }));
      }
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

  const basicFields = (
    <>
      <div className="grid grid-cols-2 gap-3">
        <label className="block min-w-0 space-y-1">
          <span className="block text-caption text-muted">{t["growth.challengeTitle"]}</span>
          <Input
            className="w-full"
            autoFocus
            value={title}
            placeholder={t["growth.challengeTitlePlaceholder"]}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <div className="min-w-0 space-y-1">
          <span className="block text-caption text-muted">{t["growth.challengeCapability"]}</span>
          <SelectButton
            value={capabilityId}
            cascade
            groups={capabilityGroups}
            emptyLabel={t["growth.challengeNone"]}
            onChange={setCapabilityId}
            className="w-full"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="block text-caption text-muted">{t["growth.challengeDifficulty"]}</span>
        <SegmentedToggle
          value={difficulty}
          options={LEVEL_VALUE_OPTIONS}
          onChange={setDifficulty}
          stretch
          className="w-full"
        />
        <p className="text-caption text-faint">
          {t[CHALLENGE_LEVEL_HINT_KEYS[Number(difficulty) - 1]]}
        </p>
        <p className="text-caption text-faint">
          {t["growth.challengePoints"].replace(
            "{points}",
            String(challengeSeasonPoints(difficultyLevel)),
          )}
        </p>
      </div>
    </>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={challenge ? t["growth.editChallenge"] : t["growth.newChallenge"]}
      size="lg"
      width="680px"
      position="center"
      closeOnBackdrop={false}
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            {t["growth.cancel"]}
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={busy || !title.trim() || (challenge === null && seasonId === null)}
            onClick={() => void save()}
          >
            {challenge ? t["growth.save"] : t["growth.create"]}
          </Button>
        </>
      }
    >
      <div className="w-full space-y-4">
        {basicFields}
      </div>
    </Modal>
  );
}
