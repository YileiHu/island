import { lazy, Suspense, useState } from "react";
import { ArrowUpRight, Loader2 } from "lucide-react";
import Button from "../Button";
import Badge from "../Badge";
import ImageGallery from "../ImageGallery";
import ImageViewer from "../ImageViewer";
import { useT } from "../../i18n";
import { growthCoverUrl } from "../../lib/growth";
import { dateKeySpan, localDateFromStamp } from "../../lib/dates";
import type { GrowthArtifact, GrowthChallenge, GrowthSeason } from "../../shared/models";
import { ARTIFACT_KIND_KEYS } from "./labels";
import GrowthDetailLayout, { GrowthDetailHeading } from "./GrowthDetailLayout";
import GrowthSectionHeading from "./GrowthSectionHeading";

const GrowthMarkdown = lazy(() => import("./GrowthMarkdown"));

interface Props {
  artifact: GrowthArtifact;
  challenges: GrowthChallenge[];
  seasons: GrowthSeason[];
  onOpenChallenge: (item: GrowthChallenge) => void;
  onOpenCapability: (id: number) => void;
}

export default function GrowthArtifactDetail({
  artifact, challenges, seasons, onOpenChallenge, onOpenCapability,
}: Props) {
  const { t } = useT();
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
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
  const galleryImages =
    artifact.images.length > 0
      ? artifact.images
      : [artifact.cover].filter((name) => name !== "");
  const viewerImages = galleryImages.map((name, index) => ({
    src: growthCoverUrl(name),
    alt: `${artifact.title} ${index + 1}`,
  }));
  const metaGrid = (
    <dl className="space-y-4">
      <div className="min-w-0">
        <dt className="field-label">{t["growth.artifactDate"]}</dt>
        <dd className="text-control tabular-nums text-secondary">{dateRange}</dd>
      </div>
      {artifact.capabilityName && (
        <div className="min-w-0">
          <dt className="field-label">{t["growth.challengeCapability"]}</dt>
          <dd className="flex items-center gap-1 break-words text-control text-secondary">
            <span className="min-w-0">{artifact.capabilityName}</span>
            {artifact.capabilityId !== null && (
              <Button variant="ghost" size="icon-xs" title={t["growth.openCapability"]}
                aria-label={t["growth.openCapability"]} onClick={() => onOpenCapability(artifact.capabilityId!)}>
                <ArrowUpRight size={14} />
              </Button>
            )}
          </dd>
        </div>
      )}
      {seasonTitle && (
        <div className="min-w-0">
          <dt className="field-label">{t["growth.season.switcher"]}</dt>
          <dd className="break-words text-control text-secondary">
            {seasonTitle}
          </dd>
        </div>
      )}
      {challenge && (
        <div className="min-w-0">
          <dt className="field-label">{t["growth.artifactChallenge"]}</dt>
          <dd className="flex items-center gap-1 break-words text-control text-secondary">
            <span className="min-w-0">{challenge.title}</span>
            <Button variant="ghost" size="icon-xs" title={t["growth.challengeDetailTitle"]}
              aria-label={t["growth.challengeDetailTitle"]} onClick={() => onOpenChallenge(challenge)}>
              <ArrowUpRight size={14} />
            </Button>
          </dd>
        </div>
      )}
    </dl>
  );

  return (
    <>
      <GrowthDetailLayout
        heading={(
          <GrowthDetailHeading title={artifact.title} intro={artifact.note}>
            <Badge variant="outline">{t[ARTIFACT_KIND_KEYS[artifact.kind]]}</Badge>
          </GrowthDetailHeading>
        )}
        aside={metaGrid}
      >
        {viewerImages.length > 0 && (
          <section>
            <GrowthSectionHeading title={t["growth.artifactImages"]} count={viewerImages.length} />
            <ImageGallery
              images={viewerImages}
              onImageClick={setViewerIndex}
            />
          </section>
        )}
        {artifact.body.trim() ? (
          <section aria-label={t["growth.artifactBody"]} className="max-w-[800px]">
            <Suspense
              fallback={
                <div className="flex items-center gap-2 py-2 text-caption text-faint">
                  <Loader2 size={14} className="animate-spin" />
                  {t["growth.loading"]}
                </div>
              }
            >
              <GrowthMarkdown content={artifact.body} />
            </Suspense>
          </section>
        ) : (
          <p className="text-caption text-faint">{t["growth.artifactNeedsContent"]}</p>
        )}
      </GrowthDetailLayout>
      <ImageViewer
        open={viewerIndex !== null}
        images={viewerImages}
        index={viewerIndex ?? 0}
        onIndexChange={setViewerIndex}
        onClose={() => setViewerIndex(null)}
        title={t["growth.artifactViewImage"]}
      />
    </>
  );
}
