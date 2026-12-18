import { Trophy } from "lucide-react";
import Modal from "../Modal";
import ItemRow from "../ItemRow";
import { useT } from "../../i18n";
import type { Translation } from "../../i18n/zh";
import { seasonRankColor } from "../../lib/colors";
import { SEASON_RANKS } from "../../shared/seasonRank";
import GrowthRankBadge from "../GrowthRankBadge";

const RULE_KEYS = [
  "growth.rankGuide.ruleChallenge",
  "growth.rankGuide.ruleReview",
  "growth.rankGuide.ruleTask",
  "growth.rankGuide.ruleDiary",
  "growth.rankGuide.ruleSeason",
] as const satisfies readonly (keyof Translation)[];

/**
 * Reference sheet for the season ranks: every badge with its threshold, then
 * the scoring rules. Opened from the rank badge on the season hero.
 */
export default function GrowthRankGuideModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useT();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t["growth.rankGuide.title"]}
      icon={Trophy}
      size="lg"
    >
      <div className="space-y-4">
        <p className="text-caption leading-relaxed text-muted">
          {t["growth.rankGuide.intro"]}
        </p>
        <ul>
          {SEASON_RANKS.map(({ key, minimum }, index) => (
            <li key={key}>
              <ItemRow
                leading={<GrowthRankBadge index={index} className="w-14 shrink-0" />}
                title={
                  <span className="font-medium" style={{ color: seasonRankColor(index).name }}>
                    {t[`growth.rank.${key}`]}
                  </span>
                }
                meta={
                  <span className="text-caption tabular-nums text-faint">
                    {t["growth.rank.points"].replace("{points}", String(minimum))}
                  </span>
                }
              />
            </li>
          ))}
        </ul>
        <section className="space-y-1.5">
          <h3 className="text-caption font-medium text-secondary">
            {t["growth.rankGuide.rulesTitle"]}
          </h3>
          <ul className="list-disc space-y-1 pl-4 text-caption leading-relaxed text-muted">
            {RULE_KEYS.map((key) => (
              <li key={key}>{t[key]}</li>
            ))}
          </ul>
        </section>
      </div>
    </Modal>
  );
}
