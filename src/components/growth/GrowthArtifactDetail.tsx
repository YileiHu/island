import { growthFieldBinding, GrowthTextSection, useGrowthDraftGuard, useGrowthField } from "./GrowthTextSection";
import { ArrowUpRight } from "lucide-react";
import Button from "../Button";
import { useT } from "../../i18n";
import { growthCoverUrl } from "../../lib/growth";
import { dateKeySpan, localDateFromStamp } from "../../lib/dates";
import type { GrowthArtifact, GrowthChallenge, GrowthSeason } from "../../shared/models";
import { ArtifactKindMark } from "./GrowthArtifactCard";
import { GrowthDetailFacts, DetailFact, LinkedCapabilityFact } from "./GrowthDetailLayout";
import ArtifactGallery from "./ArtifactGallery";
import DiamondRule from "../DiamondRule";
import DisplayTitle from "../DisplayTitle";
import IslandHorizon from "../IslandHorizon";
import { seasonTitleStyle } from "../../lib/displayTitle";
import paper from "../Desk.module.css";
import desk from "./TodayDesk.module.css";
import styles from "./ArtifactAlbum.module.css";

interface Props {
  capabilityLevel?: number;
  artifact: GrowthArtifact;
  onUpdated: (item: GrowthArtifact) => void;
  challenges: GrowthChallenge[];
  seasons: GrowthSeason[];
  onOpenChallenge: (item: GrowthChallenge) => void;
  onOpenCapability: (id: number) => void;
}

export default function GrowthArtifactDetail({
  capabilityLevel,
  artifact, onUpdated, challenges, seasons, onOpenChallenge, onOpenCapability,
}: Props) {
  const { t } = useT();
  const bind = growthFieldBinding(artifact, onUpdated,
    (id, patch) => window.desktop.updateGrowthArtifact(id, patch), state => state.artifacts);
  const note = useGrowthField(bind("note"), false);
  const body = useGrowthField(bind("body"), true);
  useGrowthDraftGuard([note, body]);
  const challenge = artifact.challengeId === null
    ? null
    : challenges.find((item) => item.id === artifact.challengeId) ?? null;
  const season =
    challenge?.seasonId != null
      ? seasons.find((item) => item.id === challenge.seasonId) ?? null
      : null;
  const seasonTitle = season?.title || challenge?.seasonTitle || "";
  const startDate = artifact.createdOn ?? localDateFromStamp(artifact.createdAt);
  const endDate = artifact.endedOn ?? "";
  const span = endDate ? dateKeySpan(startDate, endDate) : null;
  const dateRange = endDate
    ? span !== null && span > 0
      ? t["growth.artifactDateRange"]
          .replace("{start}", startDate)
          .replace("{end}", endDate)
          .replace("{days}", String(span))
      : `${startDate} – ${endDate}`
    : startDate;
  // Preserve gallery order even when the chosen cover is not the first image.
  const galleryImages = artifact.cover && !artifact.images.includes(artifact.cover)
    ? [artifact.cover, ...artifact.images]
    : artifact.images;
  const coverIndex = Math.max(0, galleryImages.indexOf(artifact.cover));
  const viewerImages = galleryImages.map((name, index) => ({
    src: growthCoverUrl(name),
    alt: `${artifact.title} ${index + 1}`,
  }));
  const metaGrid = (
    <GrowthDetailFacts>
      <LinkedCapabilityFact item={artifact} level={capabilityLevel} onOpen={onOpenCapability} />
      {challenge && (
        <DetailFact label={t["growth.artifactChallenge"]}>
          <span className="min-w-0">{challenge.title}</span>
          <Button variant="ghost" size="icon-xs" title={t["growth.challengeDetailTitle"]}
            aria-label={t["growth.challengeDetailTitle"]} onClick={() => onOpenChallenge(challenge)}>
            <ArrowUpRight size={14} />
          </Button>
        </DetailFact>
      )}
      {seasonTitle && (
        <DetailFact label={t["growth.season.switcher"]}>
          <span className="min-w-0">{seasonTitle}</span>
        </DetailFact>
      )}
    </GrowthDetailFacts>
  );

  return (
    <article className="mx-auto max-w-[1280px] space-y-7 [container-type:inline-size]">
      <div className={styles.album} data-gallery={viewerImages.length > 0 || undefined}>
        {viewerImages.length > 0 && (
          <ArtifactGallery
            key={JSON.stringify([artifact.id, artifact.cover, galleryImages])}
            images={viewerImages}
            initialIndex={coverIndex}
          />
        )}
        <header className={`${paper.stock} ${desk.letter} ${styles.frontispiece}`}>
          {!viewerImages.length && <IslandHorizon className={`${desk.watermark} ${styles.engraving}`} />}
          <div className="flex flex-col items-center gap-1 text-secondary">
            <span className="sr-only">{t["growth.artifactKind"]}</span>
            <ArtifactKindMark kind={artifact.kind} />
          </div>
          <DisplayTitle as="h2" tier="l" glowColor="var(--accent-muted)"
            className="text-balance text-primary [overflow-wrap:anywhere]">
            {artifact.title}
          </DisplayTitle>
          <div className="flex items-center justify-center gap-2 text-control tabular-nums text-secondary">
            <DiamondRule />
            <span className="min-w-0 text-balance" style={seasonTitleStyle}>
              <span className="sr-only">{t["growth.artifactDate"]}</span>{dateRange}
            </span>
            <DiamondRule mirror />
          </div>
          {metaGrid}
        </header>
      </div>
      <div className={`${paper.stock} ${desk.letter} ${styles.manuscript}`}>
        <div className="mx-auto max-w-[800px] space-y-6">
          <GrowthTextSection field={note} title={t["growth.artifactIntro"]} edit={t["growth.introEdit"]}
            placeholder={t["growth.artifactIntroPlaceholder"]} />
          <GrowthTextSection field={body} title={t["growth.artifactBody"]} edit={t["growth.bodyEdit"]}
            placeholder={t["growth.artifactBodyPlaceholder"]} />
        </div>
      </div>
    </article>
  );
}
