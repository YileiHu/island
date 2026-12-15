import { lazy, Suspense } from "react";
import { ArrowUpRight } from "lucide-react";
import TideLoader from "../TideLoader";
import Button from "../Button";
import { useT } from "../../i18n";
import { growthCoverUrl } from "../../lib/growth";
import { dateKeySpan, localDateFromStamp } from "../../lib/dates";
import type { GrowthArtifact, GrowthChallenge, GrowthSeason } from "../../shared/models";
import { ARTIFACT_KIND_KEYS } from "./labels";
import { GrowthDetailFacts, DetailFact, LinkedCapabilityFact } from "./GrowthDetailLayout";
import ArtifactGallery from "./ArtifactGallery";
import { CapabilityLaurels } from "./CapabilityHeading";
import GrowthDisplayTitle from "./GrowthDisplayTitle";
import { ChronicleHeading } from "./GrowthSectionHeading";
import { seasonTitleStyle } from "./displayTitle";

const GrowthMarkdown = lazy(() => import("./GrowthMarkdown"));

interface Props {
  capabilityLevel?: number;
  artifact: GrowthArtifact;
  challenges: GrowthChallenge[];
  seasons: GrowthSeason[];
  onOpenChallenge: (item: GrowthChallenge) => void;
  onOpenCapability: (id: number) => void;
}

export default function GrowthArtifactDetail({
  capabilityLevel,
  artifact, challenges, seasons, onOpenChallenge, onOpenCapability,
}: Props) {
  const { t } = useT();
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
      <DetailFact label={t["growth.artifactKind"]}>{t[ARTIFACT_KIND_KEYS[artifact.kind]]}</DetailFact>
      <DetailFact label={t["growth.artifactDate"]}>
        <span style={seasonTitleStyle}>{dateRange}</span>
      </DetailFact>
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
      {seasonTitle && <DetailFact label={t["growth.season.switcher"]}>{seasonTitle}</DetailFact>}
    </GrowthDetailFacts>
  );

  return (
    <article className="mx-auto max-w-[1120px] space-y-6">
      <h2 className="mx-auto flex max-w-[800px] justify-center text-center">
        <CapabilityLaurels>
          <GrowthDisplayTitle as="span" tier="l" glowColor="var(--accent-muted)" className="min-w-0 break-words px-2 text-primary">
            {artifact.title}
          </GrowthDisplayTitle>
        </CapabilityLaurels>
      </h2>
      {viewerImages.length > 0 && (
        <ArtifactGallery
          key={JSON.stringify([artifact.id, artifact.cover, galleryImages])}
          images={viewerImages}
          initialIndex={coverIndex}
        />
      )}
      {artifact.note.trim() && (
        <p className="mx-auto max-w-[680px] whitespace-pre-wrap break-words text-center text-body leading-relaxed text-secondary">
          {artifact.note}
        </p>
      )}
      {metaGrid}
      {artifact.body.trim() ? (
        <section className="mx-auto min-w-0 max-w-[800px]">
          <ChronicleHeading title={t["growth.artifactBody"]} />
          <Suspense fallback={<TideLoader scene="dialog" className="py-2" label={t["growth.loading"]} />}>
            <GrowthMarkdown content={artifact.body} />
          </Suspense>
        </section>
      ) : !artifact.note.trim() && (
        <p className="text-center text-caption text-faint">{t["growth.artifactNeedsContent"]}</p>
      )}
    </article>
  );
}
