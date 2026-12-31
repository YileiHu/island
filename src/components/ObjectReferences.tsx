import { menuGroups } from "../lib/menuGroups";
import { parseObjectUri } from "../shared/objectUri";
import { formatMediaTime, thumbnail, thumbnailTier, useMediaAccess } from "../lib/mediaAccess";
import { imagePlaceholder } from "../lib/noteImage";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type RefObject } from "react";
import { useToast } from "../lib/toast";
import { blockMenuItems } from "./editor/blockMenu";
import { embedBlockAt, referenceCommands, writeReference } from "./editor/embedBlockModel";
import { blockPresentationChange } from "./editor/blockLayout";
import { isolateHistory } from "@codemirror/commands";
import { createPortal } from "react-dom";
import { Eye, Link, Music, Pencil, RotateCcw, Scaling, Unlink, type LucideIcon } from "lucide-react";
import AudioCover from "./AudioCover";
import { EditorView } from "@codemirror/view";
import { holdContainerDrafts } from "./editor/containers/bind";
import { useT } from "../i18n";
import { useObjectActions } from "../lib/useObjectActions";
import { useContextMenu } from "../lib/useContextMenu";
import { objectRegistry, objectKey, objectKindIcon, objectKindLabel } from "../lib/objects";
import { followPreviewLink, loadNoteExcerpt } from "../lib/objectPreviews";
import { mediaPreview, parseReference, referenceSource, type ReferenceDisplay } from "../lib/objectMarkdown";
import { growthCoverUrl, levelGrade, levelScore, plainTextExcerpt } from "../lib/growth";
import { seasonRankColor } from "../lib/colors";
import { SEASON_RANKS, seasonRankDisplayIndex, seasonRankTotal } from "../shared/seasonRank";
import Button from "./Button";
import GrowthRankBadge from "./GrowthRankBadge";
import type { MenuItem } from "./ContextMenu";
import { normalizePath, parentFolder, toRelativePath } from "../lib/paths";
import { PostageStamp } from "./PropertyShell";
import PromptModal from "./PromptModal";
import CanvasSizePrompt from "./embeds/CanvasSizePrompt";
import EmbedCard, { EmbedFrame, LoadingLine, embedLabelsFor } from "./embeds/EmbedCard";
import { loadCanvasFile, subscribeEmbedData, type EmbedLoadResult } from "./embeds/loader";

type ViewRef = RefObject<EditorView | null>;
type Slot = { node: HTMLElement; source: string; id: number };
const icon = (Icon: LucideIcon) => <Icon size={14} />;

// Both markdown-it and CM own their DOM. Portals retain the host's providers,
// including live growth data, without mounting a separate root per reference.
export default function ObjectReferences({ root, editor, onOpenMedia }: {
  root: RefObject<HTMLElement | null>; editor?: ViewRef; onOpenMedia?: (node: HTMLElement) => void;
}) {
  const [slots, setSlots] = useState<Slot[]>([]);
  const { relationScope } = useObjectActions();
  useLayoutEffect(() => {
    const host = root.current;
    if (!host) return;
    let next = 0;
    const active = new Map<HTMLElement, Slot>();
    const selector = "[data-object-source]";
    const update = (records?: MutationRecord[]) => {
      let changed = false;
      for (const node of active.keys()) {
        if (!host.contains(node)) { active.delete(node); changed = true; }
      }
      function add(node: HTMLElement) {
        if (active.has(node) || !host!.contains(node)) return;
        const source = node.dataset.objectSource!;
        (node.firstElementChild as HTMLElement).hidden = true;
        active.set(node, { node, source, id: next++ });
        changed = true;
      }
      function scan(node: Node) {
        if (!(node instanceof HTMLElement)) return;
        if (node.matches(selector)) add(node);
        else node.querySelectorAll<HTMLElement>(selector).forEach(add);
      }
      if (records) records.forEach(record => record.addedNodes.forEach(scan));
      else scan(host);
      if (changed) setSlots([...active.values()]);
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(host, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      for (const node of active.keys()) (node.firstElementChild as HTMLElement).hidden = false;
    };
  }, [root]);
  return slots.map(slot => createPortal(<Reference node={slot.node} source={slot.source} editor={editor}
    onOpenMedia={onOpenMedia} />, slot.node, relationScope + "-" + slot.id));
}

interface BoardPhoto {
  photoWidth?: number;
  onPhotoReady?: (ready: boolean) => void;
}

export function ObjectCard({ uri, ...photo }: { uri: string } & BoardPhoto) {
  const [node, mount] = useState<HTMLDivElement | null>(null);
  const { relationScope } = useObjectActions();
  return <div ref={mount} inert className="markdown-preview cm-md-embed-preview w-max !p-0">
    {node && <Reference key={relationScope + uri} node={node} boardUri={uri} {...photo} />}
  </div>;
}

function Reference({ node, source = "", editor, boardUri, onOpenMedia, photoWidth, onPhotoReady }: {
  node: HTMLElement; source?: string; editor?: ViewRef; boardUri?: string;
  onOpenMedia?: (node: HTMLElement) => void;
} & BoardPhoto) {
  const { t } = useT();
  const actions = useObjectActions();
  const showToast = useToast();
  const { onContextMenu } = useContextMenu();
  const [prompt, setPrompt] = useState<"width" | "label">();
  const board = !!boardUri;
  function openReference() {
    if (onOpenMedia && display === "preview" && ref.kind === "media") return onOpenMedia(node);
    const host = node.closest(".markdown-preview");
    if (host && !board && ref.kind === "media" && display === "preview") {
      const items = [];
      let index = -1;
      for (const slot of host.querySelectorAll<HTMLElement>("[data-object-source]")) {
        const entry = mediaPreview(slot.dataset.objectSource ?? "", slot.dataset.blockCaption);
        if (!entry) continue;
        if (slot === node) index = items.length;
        items.push(entry);
      }
      if (index >= 0) return actions.showMedia({ items, index });
    }
    void actions.openTarget(uri);
  }
  const { ref, uri, display, alias, width } = useMemo(() => boardUri
    ? { ref: parseObjectUri(boardUri)!, uri: boardUri, display: "preview" as const, alias: "", width: undefined }
    : parseReference(source)!, [boardUri, source]);
  const record = "uid" in ref ? actions.catalog.get(objectKey(ref)) : undefined;
  const media = useMediaAccess(ref.kind === "media" ? ref : undefined, node);
  const [failedPreview, setFailedPreview] = useState<string>();
  // Offscreen grants expire. Retain only the geometry to avoid moving the
  // rest of the document or the board's connection points during reacquisition.
  const [photoSize, setPhotoSize] = useState<{ uri: string; width: number; height: number }>();
  const photo = media?.kind === "image" && failedPreview !== media.token ? media : undefined;
  const size = photoSize?.uri === uri ? photoSize : undefined;
  const showPhoto = !!photo || (media === undefined && !!size);
  useLayoutEffect(() => {
    if (!onPhotoReady || !photo || !size) return;
    onPhotoReady(true);
    return () => onPhotoReady(false);
  }, [onPhotoReady, photo, size]);
  const [file, setFile] = useState<{ title: string; path: string; root: string; excerpt?: string; preview?: EmbedLoadResult } | null>();
  const { relationScope } = actions;
  const latest = useRef(actions.isDiaryRoot);
  latest.current = actions.isDiaryRoot;
  useEffect(() => {
    const target = ref;
    if ("uid" in target || target.kind === "media") return;
    let revision = 0;
    async function refresh() {
      const request = ++revision;
      try {
        if ("uid" in target || target.kind === "media") return;
        const result = await followPreviewLink(relationScope, target);
        if (request !== revision) return;
        if (!result || latest.current(result.root)) { setFile(null); return; }
        const excerpt = result.kind === "note" && display === "preview"
          ? await loadNoteExcerpt(relationScope, result).catch(() => undefined)
          : undefined;
        const preview = result.kind === "canvas" && display === "preview"
          ? await loadCanvasFile(result) : undefined;
        if (request === revision) setFile(latest.current(result.root) ? null : {
          title: result.title, root: result.root, path: result.path, excerpt, preview,
        });
      } catch { if (request === revision) setFile(null); }
    }
    let unsubscribe: (() => void) | undefined;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      void refresh();
      unsubscribe = subscribeEmbedData(refresh);
    }, { rootMargin: "600px" });
    observer.observe(node);
    return () => {
      revision++;
      observer.disconnect();
      unsubscribe?.();
    };
  }, [node, ref, display, relationScope]);
  // A note also owns the portals in an active callout. Map their positions
  // against the innermost editor, never against the outer block replacement.
  const owner = editor?.current?.contentDOM.contains(node) && node.closest<HTMLElement>(".cm-editor");
  const view = owner ? EditorView.findFromDOM(owner) : null;
  useLayoutEffect(() => {
    if (prompt && view) return holdContainerDrafts(node);
  }, [prompt, view, node]);
  useLayoutEffect(() => {
    if (!view || display !== "preview" || !view.contentDOM.contains(node)) return;
    const resize = new ResizeObserver(() => view.requestMeasure());
    resize.observe(node);
    return () => resize.disconnect();
  }, [view, node, display]);
  const title = media?.title ?? record?.title ?? file?.title;
  const missing = "uid" in ref ? !record : ref.kind === "media" ? media === null : file === null;
  const pending = !("uid" in ref) && (ref.kind === "media" ? media === undefined : file === undefined);
  const unresolved = ref.kind === "media" ? t["gallery.referenceMissing"] : t["issue.brokenRef"];
  const kindLabel = objectKindLabel(t, ref.kind);
  const { task, challenge, progress, capability, artifact } = record ?? {};
  const notePath = ref.kind === "note" && file ? toRelativePath(file.path, file.root) : "";
  const meta = task ? [
    task.completedAt ? t["growth.tasks.completed"] : t["growth.tasks.pending"],
    task.dueDate ? `${t["growth.tasks.due"]} ${task.dueDate}` : "",
    task.challenge?.title ?? task.capability?.name ?? "",
  ] : challenge ? [
    t[`growth.challengeStatus.${challenge.status}`],
    progress ? `${t["growth.challenge.tasks"]} ${progress.done}/${progress.total}` : "",
    challenge.seasonTitle,
  ] : capability ? [
    levelGrade(capability.level),
    `${levelScore(capability.level)}/100`,
  ] : artifact ? [
    artifact.capabilityName,
  ] : notePath ? [
    alias ? notePath : parentFolder(notePath),
  ] : media ? [
    media.duration ? formatMediaTime(media.duration / 1000) : "",
  ] : [record?.detail];
  const metaLine = [...meta, alias && missing ? unresolved : ""].filter(Boolean).join(" · ");
  const excerpt = display === "preview" && objectRegistry[ref.kind].excerpt
    ? file?.excerpt ?? (plainTextExcerpt(record?.detail ?? "", 240) || plainTextExcerpt(record?.body ?? "", 240)) : "";
  const cover = artifact?.cover ? growthCoverUrl(artifact.cover) : undefined;
  const seasonRank = record?.season?.rank ?? null;
  const seasonPoints = seasonRank ? seasonRankTotal(seasonRank) : 0;
  const seasonRankIndex = seasonRank ? seasonRankDisplayIndex(seasonRank, seasonPoints) : -1;
  const editable = node.hasAttribute("data-inline-reference") && view?.contentDOM.contains(node);
  function change(next?: ReferenceDisplay, nextWidth = width, label = alias) {
    if (!view || !node.isConnected || !view.contentDOM.contains(node)) return;
    const from = view.posAtDOM(node);
    const to = from + source.length;
    if (view.state.doc.sliceString(from, to) !== source) return;
    const insert = next ? referenceSource(uri, next, label, nextWidth) : "";
    const layout = node.dataset.blockKind && next !== "preview" ? embedBlockAt(view.state, from)?.layout : undefined;
    writeReference(view, from, layout?.to ?? to, insert);
    view.focus();
  }
  function caption(value: string) {
    if (!view || !view.contentDOM.contains(node)) return;
    const block = embedBlockAt(view.state, view.posAtDOM(node));
    if (!block || block.reference?.uri !== uri) return;
    const patch = blockPresentationChange(view.state.doc, block.to, block.layout, { caption: value || undefined });
    if (patch) view.dispatch({ changes: patch, annotations: isolateHistory.of("full"), userEvent: "input" });
  }
  const rich = display === "preview" && (ref.kind === "canvas" || ref.kind === "pdf" || ref.kind === "note");
  function commands(): MenuItem[] {
    const { navigation, links } = actions.referenceMenu(uri, ref.kind);
    if (display === "preview" && ref.kind === "media") {
      const open = navigation.find(item => item.commandId === "open");
      if (open) open.onClick = openReference;
    }
    const items: MenuItem[] = [];
    if (editable) {
      if ((rich && file && ref.kind === "canvas") || (display === "preview" && ref.kind === "media")) {
        if (!showPhoto) items.push({ commandId: "size", label: t["blockToolbar.size"], icon: icon(Scaling), onClick: () => setPrompt("width") });
        if (width) items.push({ label: t["embed.resetWidth"], icon: icon(RotateCcw), onClick: () => change(display, 0) });
      }
      if ((rich && file) || ref.kind === "media") items.push({ label: t["embed.label"], icon: icon(Pencil), onClick: () => setPrompt("label") });
      items.push({
        commandId: "display", label: display === "inline" ? t["object.expand"] : t["object.collapse"],
        icon: icon(display === "inline" ? Eye : Link),
        onClick: () => change(display === "inline" ? "preview" : "inline"),
      });
    }
    return menuGroups(navigation, items, links, editable && !node.dataset.blockKind ? [
      { label: t["object.remove"], icon: icon(Unlink), danger: true, onClick: () => change() },
    ] : []);
  }
  useLayoutEffect(() => {
    if (board || !node.dataset.blockKind) return;
    referenceCommands.set(node, commands);
    return () => { referenceCommands.delete(node); };
  });
  function menu(event: MouseEvent) {
    event.stopPropagation();
    const block = editable && view && node.dataset.blockKind && embedBlockAt(view.state, view.posAtDOM(node));
    const items = block && block.reference && view
      ? blockMenuItems(view, block, node, t, showToast).items : commands();
    onContextMenu(event, items, { preserveFocus: true });
  }
  const { pdf } = actions.files;
  const pdfDoc = useMemo(() => {
    if (!rich || ref.kind !== "pdf" || !file) return;
    const root = normalizePath(file.root);
    const path = normalizePath(file.path);
    return pdf.documents.find(item => normalizePath(item.path) === path && normalizePath(item.repoPath) === root);
  }, [pdf.documents, file, rich, ref.kind]);
  const close = () => setPrompt(undefined);
  const prompts = <>
    {prompt === "width" && <CanvasSizePrompt onClose={close} prompt={{
      title: t["blockToolbar.size"], value: String(width ?? ""), write: value => change(display, Number(value)),
    }} />}
    {prompt === "label" && <PromptModal open title={t["embed.label"]} initialValue={alias}
      onSubmit={value => change(display, width, value.trim())} onClose={close}
      secondaryAction={alias ? { label: t["blockToolbar.clearCaption"], onClick: () => {
        change(display, width, "");
        close();
      } } : undefined} />}
  </>;
  const leading = (
    <span className="md-embed-record-icon">
      {icon(objectKindIcon(ref.kind))}
      <span className="truncate">{media ? t[`gallery.${media.kind}`] : kindLabel}</span>
    </span>
  );
  if (rich && file && ref.kind !== "note") {
    let resolved: EmbedLoadResult = file.preview ?? { status: "missing" };
    if (ref.kind === "pdf") {
      resolved = pdfDoc ? { status: "ready", data: { kind: "pdf", doc: pdfDoc } }
        : { status: pdf.loaded ? "missing" : "loading" };
    }
    return <span className="cm-md-embed-host" onContextMenu={menu}>
      <EmbedCard spec={{ kind: ref.kind, target: uri, label: alias, size: width ? { width } : null }}
        ctx={{ vaultPath: file.root, noteDir: file.root }} resolved={resolved} insideBoard={board}
        labels={embedLabelsFor(t)} editable={false} onOpen={openReference}
        leading={leading} heading={alias || title} />
      {prompts}
    </span>;
  }
  const label = alias || title || (missing ? unresolved : pending ? t["embed.loading"] : kindLabel);
  if (display === "preview") {
    const mediaWidth = photoWidth ?? width ?? 320;
    const longEdge = size ? mediaWidth * Math.max(1, size.height / size.width) : mediaWidth;
    const tier = photo ? thumbnailTier(longEdge * window.devicePixelRatio) : undefined;
    const preview = showPhoto ? {
      src: photo ? thumbnail(photo.token, photo.ref.assetId, tier) : imagePlaceholder(size?.width, size?.height),
      alt: photo ? label : "",
      loaded(img: HTMLImageElement) {
        if (photo && !size && img.naturalWidth && img.naturalHeight) {
          setPhotoSize({ uri, width: img.naturalWidth, height: img.naturalHeight });
        }
      },
      failed() { if (photo) setFailedPreview(photo.token); },
    } : undefined;
    if (preview && !board) {
      const align = node.dataset.blockAlign;
      return <span className="cm-md-embed-host" onContextMenu={menu}>
        <EmbedCard spec={{ kind: "image", target: uri, size: { width: mediaWidth }, label: node.dataset.blockCaption,
          align: align === "left" || align === "right" ? align : undefined }}
          photo={preview} labels={embedLabelsFor(t)} editable={!!editable} onOpen={openReference}
          onSizeCommit={editable ? next => change(display, next?.width ?? 0) : undefined}
          onLabelCommit={editable && node.dataset.blockKind ? caption : undefined} />
        {prompts}
      </span>;
    }
    const artwork = showPhoto ? null : media?.kind === "audio" ? (
      <AudioCover view={media.token} id={media.ref.assetId} className="max-h-72 w-full object-contain"
        fallback={<Music className="text-secondary" />} />
    ) : media ? (
      failedPreview === media.token ? <span className="text-caption text-muted">{t["gallery.previewFailed"]}</span>
        : <img className="max-h-72 w-full object-contain" src={thumbnail(media.token, media.ref.assetId)}
            alt={label} draggable={false} onError={() => setFailedPreview(media.token)} />
    ) : cover && cover !== failedPreview ? (
      <span className="md-embed-artifact-cover">
        <img loading="lazy" src={cover} alt="" draggable={false} onError={() => setFailedPreview(cover)} />
      </span>
    ) : null;
    const text = <>
      <span className="md-embed-record-title">
        {leading}
        {metaLine && <span className="md-embed-text-meta">{metaLine}</span>}
      </span>
      <span className="md-embed-text-title">{label}</span>
      {seasonRank && (
        <span className="md-embed-season-rank" style={{ color: seasonRankColor(seasonRankIndex).name }}>
          {t[`growth.rank.${SEASON_RANKS[seasonRankIndex].key}`]}
          <span>{t["growth.rank.points"].replace("{points}", String(seasonPoints))}</span>
        </span>
      )}
      {excerpt && excerpt !== label && <span className="md-embed-text-excerpt">{excerpt}</span>}
    </>;
    return (
      <span className="cm-md-embed-host" onContextMenu={menu}>
        <EmbedFrame kind={ref.kind} width={ref.kind === "media" ? mediaWidth : undefined}
          openLabel={showPhoto ? `${t["embed.open"]} ${label}` : t["embed.open"]}
          title={showPhoto ? undefined : title || label} onOpen={board ? undefined : openReference}>
          {preview ? (
            <img className="h-auto w-full" alt={preview.alt} draggable={false}
              width={size?.width} height={size?.height}
              src={preview.src} onLoad={event => preview.loaded(event.currentTarget)} onError={preview.failed} />
          ) : pending ? <LoadingLine text={t["embed.loading"]} /> : artwork ? (
            <div className="md-embed-artifact-body">
              {artwork}
              <div className="md-embed-record-text md-embed-artifact-text">{text}</div>
            </div>
          ) : seasonRank ? (
            <div className="md-embed-season-body">
              <span className="md-embed-season-badge">
                <GrowthRankBadge index={seasonRankIndex} className="w-full" />
              </span>
              <div className="md-embed-record-text">{text}</div>
            </div>
          ) : (
            <div className="md-embed-text" data-missing={missing || undefined}>
              <div className="md-embed-record-text">{text}</div>
              {!missing && ref.kind !== "media" && <span aria-hidden><PostageStamp kind={ref.kind} /></span>}
            </div>
          )}
        </EmbedFrame>
        {prompts}
      </span>
    );
  }
  return (
    <><Button type="button" variant="plain" size="xs" data-inline-object="" data-missing={missing || undefined}
      title={missing ? unresolved : title || label} data-tooltip-plain=""
      onMouseDown={event => event.preventDefault()}
      onClick={event => { event.stopPropagation(); openReference(); }}
      onContextMenu={menu}>
      {icon(objectKindIcon(ref.kind))}
      <span className="min-w-0 truncate">{label}{alias && missing && " · " + unresolved}</span>
    </Button>{prompts}</>
  );
}
