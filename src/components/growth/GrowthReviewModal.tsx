import { useEffect, useMemo, useState } from "react";
import { SkeletonRows } from "../Skeleton";
import Modal from "../Modal";
import Button from "../Button";
import Input, { Textarea } from "../Input";
import SelectButton from "../SelectButton";
import SegmentedToggle from "../SegmentedToggle";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { dateKey, localDateFromStamp } from "../../lib/dates";
import type {
  GrowthCapability,
  GrowthChallenge,
  GrowthEvidence,
  GrowthEvidenceKind,
} from "../../shared/models";
import {
  levelScore,
  passedChallengeCount,
  requiredChallengeCount,
} from "../../lib/growth";
import {
  EVIDENCE_KINDS,
  EVIDENCE_KIND_KEYS,
  LEVEL_HINT_KEYS,
  LEVEL_VALUE_OPTIONS,
} from "./labels";
import GrowthGradeMark from "./GrowthGradeMark";
import { CapabilityLaurels } from "./CapabilityHeading";
import { ArrowRight } from "lucide-react";

function ReviewGrade({ label, level }: { label: string; level: number }) {
  const { t } = useT();
  return (
    <span className="flex min-w-0 flex-col items-center gap-1">
      {label}
      <CapabilityLaurels>
        <GrowthGradeMark level={level} size="md" showName className="min-w-0 flex-wrap justify-center" />
      </CapabilityLaurels>
      <span className="tabular-nums">{t["growth.rank.points"].replace("{points}", String(levelScore(level)))}</span>
    </span>
  );
}

interface Props {
  open: boolean;
  capability: GrowthCapability | null;
  challenges: GrowthChallenge[];
  onClose: () => void;
  onReviewed: () => void;
}

export default function GrowthReviewModal({ open, capability, challenges, onClose, onReviewed }: Props) {
  const { t } = useT();
  const showToast = useToast();
  const [level, setLevel] = useState("1");
  const [note, setNote] = useState("");
  const [evidence, setEvidence] = useState<GrowthEvidence[]>([]);
  const [loading, setLoading] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newKind, setNewKind] = useState<GrowthEvidenceKind>("feedback");
  const [busy, setBusy] = useState(false);

  const capabilityId = capability?.id ?? null;
  const currentLevel = capability?.level ?? 1;

  useEffect(() => {
    if (!open || capabilityId === null) return;
    setLevel(String(currentLevel));
    setNote("");
    setNewTitle("");
    setNewKind("feedback");
    setEvidence([]);
    setLoading(true);
    let cancelled = false;
    window.desktop
      .listGrowthEvidence(capabilityId)
      .then((rows) => { if (!cancelled) setEvidence(rows); })
      .catch(() => { if (!cancelled) setEvidence([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [open, capabilityId, currentLevel]);

  const hasFreshEvidence = evidence.some(
    (row) => !capability?.lastReviewedAt || row.createdAt > capability.lastReviewedAt,
  );
  const canRaise = !loading && hasFreshEvidence;
  const nextLevel = currentLevel + 1;
  const hasNext = nextLevel <= LEVEL_VALUE_OPTIONS.length;
  const passedChallenges = capability ? passedChallengeCount(challenges, capability.id) : 0;
  const challengeGateOk = (target: number) =>
    target < 3 || passedChallenges >= requiredChallengeCount(target);

  const kindOptions = useMemo(
    () => EVIDENCE_KINDS.map((kind) => ({ value: kind, label: t[EVIDENCE_KIND_KEYS[kind]] })),
    [t],
  );

  const addEvidence = async () => {
    if (capabilityId === null || busy) return;
    const title = newTitle.trim();
    if (!title) return;
    setBusy(true);
    try {
      const created = await window.desktop.addGrowthEvidence(capabilityId, {
        kind: newKind,
        title,
        detail: "",
        url: "",
        happenedOn: dateKey(new Date()),
      });
      setEvidence((rows) => [created, ...rows]);
      setNewTitle("");
      onReviewed();
    } catch {
      showToast(t["common.actionFailed"], "error");
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (capabilityId === null || busy) return;
    setBusy(true);
    try {
      await window.desktop.reviewGrowthCapability(capabilityId, {
        level: Number(level),
        note,
      });
      onReviewed();
      onClose();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes("GROWTH_EVIDENCE_REQUIRED")) {
        showToast(t["growth.evidenceRequired"], "error");
      } else if (message.includes("GROWTH_CHALLENGE_REQUIRED")) {
        showToast(t["growth.challengeRequired"], "error");
      } else if (message.includes("GROWTH_LEVEL_JUMP")) {
        showToast(t["growth.levelJump"], "error");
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
      title={capability ? t["growth.reviewTitle"].replace("{name}", capability.name) : t["growth.review"]}
      size="lg"
      position="center"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            {t["growth.cancel"]}
          </Button>
          <Button variant="primary" size="sm" disabled={busy} onClick={() => void submit()}>
            {t["growth.reviewSave"]}
          </Button>
        </>
      }
    >
      {capability && (
        <div className="space-y-6">
          <section className="space-y-3">
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-center text-caption text-tertiary">
              <ReviewGrade label={t["growth.board.current"]} level={currentLevel} />
              <ArrowRight size={16} aria-hidden />
              <ReviewGrade label={t["growth.reviewResult"]} level={Number(level)} />
            </div>
            <SegmentedToggle
              value={level}
              options={LEVEL_VALUE_OPTIONS.map((option) => {
                const value = Number(option.value);
                // Same rules the DB enforces: one level per review, evidence
                // first, and a passed challenge for every level above L2.
                return {
                  ...option,
                  disabled:
                    value > currentLevel + 1 ||
                    (value > currentLevel && (!canRaise || !challengeGateOk(value))),
                };
              })}
              onChange={setLevel}
              stretch
              className="w-full"
            />
            <p className="text-control leading-relaxed text-secondary">{t[LEVEL_HINT_KEYS[Number(level) - 1]]}</p>
            {hasNext && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-tertiary">
                <span>{t["growth.nextLevel"]} · {LEVEL_VALUE_OPTIONS[currentLevel].label}</span>
                {!loading && (
                  <span className={canRaise ? "text-secondary" : "text-[var(--accent-text)]"}>
                    {canRaise ? t["growth.reviewEvidenceReady"] : t["growth.reviewEvidenceRequired"]}
                  </span>
                )}
                {nextLevel >= 3 && (
                  <span className={challengeGateOk(nextLevel) ? "text-secondary" : "text-[var(--accent-text)]"}>
                    {t["growth.reviewChallengeCount"]
                      .replace("{count}", String(passedChallenges))
                      .replace("{need}", String(requiredChallengeCount(nextLevel)))}
                  </span>
                )}
              </div>
            )}
          </section>
          <section className="space-y-2">
            <div className="flex items-baseline gap-2">
              <span className="text-control font-semibold text-secondary">{t["growth.evidence"]}</span>
              {!loading && <span className="text-caption text-tertiary">{t["growth.evidenceCountShort"].replace("{count}", String(evidence.length))}</span>}
            </div>
            {loading ? (
              <SkeletonRows count={2} />
            ) : evidence.length === 0 ? (
              <p className="text-caption text-faint">{t["growth.emptyEvidence"]}</p>
            ) : (
              <ul className="space-y-1.5">
                {evidence.slice(0, 6).map((row) => (
                  <li key={row.id} className="flex items-center gap-2 text-caption text-secondary">
                    <span className="w-16 shrink-0 text-tertiary">{t[EVIDENCE_KIND_KEYS[row.kind]]}</span>
                    <span className="min-w-0 flex-1 truncate">{row.title}</span>
                    <span className="shrink-0 text-tertiary tabular-nums">{row.happenedOn ?? localDateFromStamp(row.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <SelectButton
                value={newKind}
                options={kindOptions}
                onChange={(value) => setNewKind(value as GrowthEvidenceKind)}
                className="w-28 flex-shrink-0"
              />
              <Input
                className="min-w-[min(100%,160px)] flex-1"
                value={newTitle}
                placeholder={t["growth.evidenceTitlePlaceholder"]}
                aria-label={t["growth.evidenceTitle"]}
                onChange={(event) => setNewTitle(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.nativeEvent.isComposing && !event.repeat) {
                    event.preventDefault();
                    void addEvidence();
                  }
                }}
              />
              <Button
                variant="secondary"
                size="sm"
                disabled={busy || !newTitle.trim()}
                onClick={() => void addEvidence()}
              >
                {t["growth.addEvidence"]}
              </Button>
            </div>
          </section>

          <label className="block space-y-2">
            <span className="block text-control font-semibold text-secondary">{t["growth.reviewNote"]}</span>
            <Textarea
              className="w-full"
              rows={3}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
        </div>
      )}
    </Modal>
  );
}
