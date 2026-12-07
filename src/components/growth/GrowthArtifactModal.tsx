import { useEffect, useMemo, useState } from "react";
import { FileText, Pencil } from "lucide-react";
import Modal from "../Modal";
import Button from "../Button";
import Input, { Textarea } from "../Input";
import SelectButton from "../SelectButton";
import DateField from "../DateField";
import GrowthArtifactBodyModal from "./GrowthArtifactBodyModal";
import GrowthArtifactGalleryField from "./GrowthArtifactGalleryField";
import useGrowthImagesDraft from "./useGrowthImagesDraft";
import ImageViewer from "../ImageViewer";
import { growthCoverUrl, plainTextExcerpt } from "../../lib/growth";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { dateKey, localDateFromStamp } from "../../lib/dates";
import { capabilityGroupsByDomain } from "../../lib/capabilityGroups";
import type {
  GrowthArtifact,
  GrowthArtifactKind,
  GrowthCapability,
  GrowthChallenge,
  GrowthDomain,
} from "../../shared/models";
import type { GrowthArtifactDefaults } from "./types";
import { ARTIFACT_KIND_KEYS } from "./labels";

interface Props {
  open: boolean;
  /** null = create */
  artifact: GrowthArtifact | null;
  defaults: GrowthArtifactDefaults;
  capabilities: GrowthCapability[];
  domains: GrowthDomain[];
  challenges: GrowthChallenge[];
  onClose: () => void;
  onSaved: (artifact: GrowthArtifact) => void;
}

const ARTIFACT_KINDS: GrowthArtifactKind[] = ["demo", "doc", "software", "release", "other"];

export default function GrowthArtifactModal({
  open,
  artifact,
  defaults,
  capabilities,
  domains,
  challenges,
  onClose,
  onSaved,
}: Props) {
  const { t } = useT();
  const showToast = useToast();
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<GrowthArtifactKind>("demo");
  const [createdOn, setCreatedOn] = useState("");
  const [endedOn, setEndedOn] = useState("");
  const [capabilityId, setCapabilityId] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [note, setNote] = useState("");
  const [body, setBody] = useState("");
  const [bodyOpen, setBodyOpen] = useState(false);
  const [cover, setCover] = useState("");
  const [busy, setBusy] = useState(false);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const initialImages = artifact
    ? artifact.images.length > 0
      ? artifact.images
      : [artifact.cover].filter((name) => name !== "")
    : [];
  const { images, add, remove, reorder, commitAfterSave, discardOnCancel, max } = useGrowthImagesDraft({
    open,
    initialImages,
    pickTitle: t["growth.artifactCoverDialogTitle"],
  });

  useEffect(() => {
    if (open) return;
    setPreviewIndex(null);
    setBodyOpen(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setTitle(artifact?.title ?? "");
    setKind(artifact?.kind ?? "demo");
    const defaultStart =
      artifact?.createdOn ??
      defaults.createdOn ??
      (artifact ? localDateFromStamp(artifact.createdAt) : dateKey(new Date()));
    setCreatedOn(defaultStart);
    setEndedOn(artifact ? artifact.endedOn ?? "" : defaultStart);
    setCapabilityId(
      artifact?.capabilityId
        ? String(artifact.capabilityId)
        : defaults.capabilityId
          ? String(defaults.capabilityId)
          : "",
    );
    setChallengeId(
      artifact?.challengeId
        ? String(artifact.challengeId)
        : defaults.challengeId
          ? String(defaults.challengeId)
          : "",
    );
    setNote(artifact?.note ?? "");
    setBody(artifact?.body ?? "");
    setCover(artifact?.cover || (artifact?.images?.[0] ?? ""));
  }, [open, artifact, defaults]);

  const capabilityGroups = useMemo(
    () => capabilityGroupsByDomain(capabilities, domains),
    [capabilities, domains],
  );
  const kindOptions = useMemo(
    () => ARTIFACT_KINDS.map((value) => ({ value, label: t[ARTIFACT_KIND_KEYS[value]] })),
    [t],
  );
  const challengeOptions = useMemo(
    () => [
      { value: "", label: t["growth.challengeNone"] },
      ...challenges.map((challenge) => ({
        value: String(challenge.id),
        label: challenge.seasonTitle
          ? `${challenge.seasonTitle} · ${challenge.title}`
          : challenge.title,
      })),
    ],
    [challenges, t],
  );

  const changeChallenge = (value: string) => {
    setChallengeId(value);
    const selected = challenges.find((challenge) => String(challenge.id) === value);
    // A work that comes from a challenge almost always proves that same
    // capability; the select stays editable afterwards.
    if (selected?.capabilityId) setCapabilityId(String(selected.capabilityId));
  };

  const close = () => {
    discardOnCancel();
    onClose();
  };

  const addImage = async () => {
    const name = await add();
    if (name && !cover) setCover(name);
  };

  const removeImage = (name: string) => {
    remove(name);
    if (cover === name) {
      const next = images.find((item) => item !== name) ?? "";
      setCover(next);
    }
  };

  const setCoverImage = (name: string) => {
    setCover(name);
  };

  const save = async () => {
    if (busy) return;
    const clean = title.trim();
    if (!clean) return;
    if (createdOn && endedOn && endedOn < createdOn) {
      showToast(t["growth.artifactDateRangeInvalid"], "error");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        capabilityId: capabilityId === "" ? null : Number(capabilityId),
        challengeId: challengeId === "" ? null : Number(challengeId),
        title: clean,
        kind,
        // The link field is gone from the form; keep an existing link intact.
        url: artifact?.url ?? "",
        note,
        body,
        cover: cover || images[0] || "",
        images,
        createdOn: createdOn === "" ? null : createdOn,
        endedOn: endedOn === "" ? null : endedOn,
      };
      const saved = artifact
        ? await window.desktop.updateGrowthArtifact(artifact.id, payload)
        : await window.desktop.createGrowthArtifact(payload);
      // The row now points at this gallery: drop every replaced file.
      commitAfterSave(images);
      onSaved(saved);
      onClose();
    } catch {
      showToast(t["common.actionFailed"], "error");
    } finally {
      setBusy(false);
    }
  };

  const metaFields = (
    <>
      <div className="grid grid-cols-2 gap-3">
        <label className="block min-w-0 space-y-1">
          <span className="block text-caption text-muted">{t["growth.artifactTitle"]}</span>
          <Input
            className="w-full"
            autoFocus
            value={title}
            placeholder={t["growth.artifactTitlePlaceholder"]}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <div className="min-w-0 space-y-1">
          <span className="block text-caption text-muted">{t["growth.artifactKind"]}</span>
          <SelectButton
            value={kind}
            options={kindOptions}
            onChange={(value) => setKind(value as GrowthArtifactKind)}
            className="w-full"
          />
        </div>
        <label className="block min-w-0 space-y-1">
          <span className="block text-caption text-muted">{t["growth.artifactStartDate"]}</span>
          <DateField className="w-full" value={createdOn} onChange={setCreatedOn} />
        </label>
        <label className="block min-w-0 space-y-1">
          <span className="block text-caption text-muted">{t["growth.artifactEndDate"]}</span>
          <DateField className="w-full" value={endedOn} onChange={setEndedOn} />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="min-w-0 space-y-1">
          <span className="block text-caption text-muted">{t["growth.challengeCapability"]}</span>
          <SelectButton
            value={capabilityId}
            groups={capabilityGroups}
            emptyLabel={t["growth.challengeNone"]}
            onChange={setCapabilityId}
            className="w-full"
          />
        </div>
        <div className="min-w-0 space-y-1">
          <span className="block text-caption text-muted">{t["growth.artifactChallenge"]}</span>
          <SelectButton
            value={challengeId}
            options={challengeOptions}
            onChange={changeChallenge}
            className="w-full"
          />
        </div>
      </div>
    </>
  );

  const bodyPreview = plainTextExcerpt(body, 80);
  const writingFields = (
    <>
      <label className="block space-y-1">
        <span className="block text-caption text-muted">{t["growth.artifactIntro"]}</span>
        <Textarea
          className="w-full"
          rows={2}
          value={note}
          placeholder={t["growth.artifactIntroPlaceholder"]}
          onChange={(event) => setNote(event.target.value)}
        />
      </label>

      <div className="min-w-0 space-y-1">
        <span className="block text-caption text-muted">{t["growth.artifactBody"]}</span>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="w-full"
          aria-label={t["growth.artifactBody"]}
          aria-haspopup="dialog"
          onClick={() => setBodyOpen(true)}
        >
          <span className="flex w-full min-w-0 items-center gap-2 text-left">
            <FileText size={14} className="shrink-0 text-muted" />
            <span className={`min-w-0 flex-1 truncate ${bodyPreview ? "text-primary" : "text-muted"}`}>
              {bodyPreview || t["growth.artifactBodyButtonPlaceholder"]}
            </span>
            <Pencil size={14} className="shrink-0 text-muted" />
          </span>
        </Button>
      </div>
    </>
  );

  return (
    <>
      <Modal
        open={open}
        onClose={close}
        title={artifact ? t["growth.editArtifact"] : t["growth.newArtifact"]}
        size="lg"
        width="680px"
        position="center"
        closeOnBackdrop={false}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={close}>
              {t["growth.cancel"]}
            </Button>
            <Button variant="primary" size="sm" disabled={busy || !title.trim()} onClick={() => void save()}>
              {artifact ? t["growth.save"] : t["growth.create"]}
            </Button>
          </>
        }
      >
        <div className="w-full">
          <GrowthArtifactGalleryField
            images={images}
            cover={cover}
            max={max}
            onAdd={() => void addImage()}
            onRemove={removeImage}
            onSetCover={setCoverImage}
            onReorder={reorder}
            onPreview={setPreviewIndex}
          />
          <div className="mt-4 w-full space-y-4">
            {metaFields}
            {writingFields}
          </div>
        </div>
      </Modal>
      {bodyOpen && (
        <GrowthArtifactBodyModal value={body} onCommit={setBody} onClose={() => setBodyOpen(false)} />
      )}
      <ImageViewer
        open={previewIndex !== null}
        images={images.map((name, index) => ({
          src: growthCoverUrl(name),
          alt: `${title || t["growth.artifactImages"]} ${index + 1}`,
        }))}
        index={previewIndex ?? 0}
        onIndexChange={setPreviewIndex}
        onClose={() => setPreviewIndex(null)}
        title={t["growth.artifactViewImage"]}
      />
    </>
  );
}
