import { lazy, Suspense, useEffect, useState } from "react";
import { ExternalLink, Loader2, Pencil } from "lucide-react";
import Modal from "../Modal";
import Button from "../Button";
import Badge from "../Badge";
import ImageGallery from "../ImageGallery";
import ImageViewer from "../ImageViewer";
import SectionCard from "../SectionCard";
import { useElementSize } from "../useElementSize";
import { useT } from "../../i18n";
import { ACCENT_PALETTE } from "../../lib/colors";
import { growthCoverUrl } from "../../lib/growth";
import { dateKeySpan, localDateFromStamp } from "../../lib/dates";
import type { GrowthArtifact, GrowthChallenge, GrowthSeason } from "../../shared/models";
import { ARTIFACT_KIND_KEYS } from "./labels";
import { DETAIL_TWO_COLUMN_WIDTH } from "./layout";
import GrowthInfoCard from "./GrowthInfoCard";

const GrowthMarkdown = lazy(() => import("./GrowthMarkdown"));

interface Props {
  open: boolean;
  artifact: GrowthArtifact | null;
  challenges: GrowthChallenge[];
  seasons: GrowthSeason[];
  onClose: () => void;
  onEdit: (artifact: GrowthArtifact) => void;
}

/** Reading view for one work: gallery, season-tinted intro, story, and actions. */
export default function GrowthArtifactDetail({
  open,
  artifact,
  challenges,
  seasons,
  onClose,
  onEdit,
}: Props) {
  const { t } = useT();
  const [bodyRef, { width }] = useElementSize<HTMLDivElement>();
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  useEffect(() => {
    setViewerIndex(null);
  }, [open, artifact?.id]);

  if (!artifact) return null;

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
  const hasLink = artifact.url.trim() !== "";
  const twoColumn = width >= DETAIL_TWO_COLUMN_WIDTH;

  const galleryImages =
    artifact.images.length > 0
      ? artifact.images
      : [artifact.cover].filter((name) => name !== "");
  const viewerImages = galleryImages.map((name, index) => ({
    src: growthCoverUrl(name),
    alt: `${artifact.title} ${index + 1}`,
  }));
  const openZoom = (index: number) => setViewerIndex(index);
  const closeZoom = () => setViewerIndex(null);
  const rail =
    twoColumn && galleryImages.length > 0 ? (
      <SectionCard
        title=""
        showHeader={false}
        className="flex w-44 min-h-0 flex-shrink-0 flex-col"
        bodyClassName="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-2"
      >
        {galleryImages.map((name, index) => (
          <img
            key={name}
            src={growthCoverUrl(name)}
            alt=""
            draggable={false}
            role="button"
            tabIndex={0}
            title={t["growth.artifactViewImage"]}
            aria-label={`${t["growth.artifactViewImage"]} ${index + 1}`}
            onClick={() => openZoom(index)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              openZoom(index);
            }}
            className="image-tile image-tile-zoom w-full flex-shrink-0"
          />
        ))}
      </SectionCard>
    ) : null;
  const imagesBlock =
    width > 0 && !twoColumn && galleryImages.length > 0 ? (
      <SectionCard
        title=""
        showHeader={false}
        bodyClassName="p-2"
      >
        <ImageGallery
          className="flex-shrink-0"
          images={galleryImages.map((name) => ({
            src: growthCoverUrl(name),
            ariaLabel: t["growth.artifactViewImage"],
          }))}
          onImageClick={openZoom}
        />
      </SectionCard>
    ) : null;

  const metaGrid = (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
      <div className="min-w-0">
        <dt className="text-caption text-faint">{t["growth.artifactDate"]}</dt>
        <dd className="mt-0.5 text-caption tabular-nums text-secondary">{dateRange}</dd>
      </div>
      {artifact.capabilityName && (
        <div className="min-w-0">
          <dt className="text-caption text-faint">{t["growth.challengeCapability"]}</dt>
          <dd className="mt-0.5 break-words text-caption text-secondary">
            {artifact.capabilityName}
          </dd>
        </div>
      )}
      {seasonTitle && (
        <div className="min-w-0">
          <dt className="text-caption text-faint">{t["growth.season.switcher"]}</dt>
          <dd className="mt-0.5 break-words text-caption text-secondary">
            {seasonTitle}
          </dd>
        </div>
      )}
      {challenge && (
        <div className="min-w-0">
          <dt className="text-caption text-faint">{t["growth.artifactChallenge"]}</dt>
          <dd className="mt-0.5 break-words text-caption text-secondary">
            {challenge.title}
          </dd>
        </div>
      )}
    </dl>
  );

  const reading = (
    <>
      <GrowthInfoCard
        // A work belongs to the app, not to a season colour: the card takes the
        // live theme accent so it reads as "this project" in any theme.
        palette={ACCENT_PALETTE}
        title={artifact.title}
        className="flex-shrink-0"
        intro={artifact.note}
        introTinted
        badges={(
          <Badge variant="outline" className="mt-1 flex-shrink-0">
            {t[ARTIFACT_KIND_KEYS[artifact.kind]]}
          </Badge>
        )}
      >
        {metaGrid}
      </GrowthInfoCard>

      {artifact.body.trim() ? (
        <SectionCard
          title={t["growth.artifactBody"]}
          showHeader={false}
          className={twoColumn ? "flex min-h-0 flex-1 flex-col" : ""}
          bodyClassName={
            twoColumn
              ? "min-h-0 flex-1 overflow-y-auto p-3"
              : "p-3"
          }
        >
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
        </SectionCard>
      ) : (
        <p className="text-caption text-faint">{t["growth.artifactNeedsContent"]}</p>
      )}
    </>
  );

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={t["growth.artifactDetailTitle"]}
        layout="document"
        position="center"
        headerActions={
          <>
            <Button
              variant="ghost"
              size="icon-sm"
              title={hasLink ? t["growth.artifactOpenLink"] : t["growth.artifactNoLink"]}
              aria-label={hasLink ? t["growth.artifactOpenLink"] : t["growth.artifactNoLink"]}
              disabled={!hasLink}
              onClick={() => {
                if (hasLink) void window.desktop.openUrl(artifact.url);
              }}
            >
              <ExternalLink size={15} />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              title={t["growth.editArtifact"]}
              aria-label={t["growth.editArtifact"]}
              onClick={() => onEdit(artifact)}
            >
              <Pencil size={15} />
            </Button>
          </>
        }
      >
        <div
          ref={bodyRef}
          className={`w-full ${twoColumn ? "flex h-full min-h-0 flex-col" : ""}`}
        >
          {twoColumn ? (
            <div className="flex min-h-0 flex-1 gap-4">
              {rail}
              <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4">{reading}</div>
            </div>
          ) : (
            <>
              {imagesBlock}
              <div className={`${imagesBlock ? "mt-4 " : ""}space-y-4`}>{reading}</div>
            </>
          )}
        </div>
      </Modal>
      <ImageViewer
        open={viewerIndex !== null}
        images={viewerImages}
        index={viewerIndex ?? 0}
        onIndexChange={setViewerIndex}
        onClose={closeZoom}
        title={t["growth.artifactViewImage"]}
      />
    </>
  );
}
