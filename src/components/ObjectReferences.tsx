import { menuGroups } from "../lib/menuGroups";
import { parseObjectUri } from "../shared/objectUri";
import { thumbnail, useMediaAccess } from "../lib/mediaAccess";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type RefObject } from "react";
import { useToast } from "../lib/toast";
import { blockMenuItems } from "./editor/blockMenu";
import { embedBlockAt, referenceCommands, writeReference } from "./editor/embedBlockModel";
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
import { parseReference, referenceSource, type ReferenceDisplay } from "../lib/objectMarkdown";
import { growthCoverUrl, levelGrade, levelScore, plainTextExcerpt } from "../lib/growth";
import { seasonRankColor } from "../lib/colors";
import { SEASON_RANKS, seasonRankDisplayIndex, seasonRankTotal } from "../shared/seasonRank";
import Button from "./Button";
import GrowthRankBadge from "./GrowthRankBadge";
import type { MenuItem } from "./ContextMenu";
import { normalizePath } from "../lib/paths";
import PromptModal from "./PromptModal";
import CanvasSizePrompt from "./embeds/CanvasSizePrompt";
import EmbedCard, { embedLabelsFor } from "./embeds/EmbedCard";
import { loadCanvasFile, subscribeEmbedData, type EmbedLoadResult } from "./embeds/loader";

type ViewRef = RefObject<EditorView | null>;
type Slot = { node: HTMLElement; source: string; id: number };
const icon = (Icon: LucideIcon) => <Icon size={14} />;

// Both markdown-it and CM own their DOM. Portals retain the host's providers,
// including live growth data, without mounting a separate root per reference.
export default function ObjectReferences({ root, editor }: {
  root: RefObject<HTMLElement | null>; editor?: ViewRef;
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
  return slots.map(slot => createPortal(<Reference node={slot.node} source={slot.source} editor={editor} />, slot.node, relationScope + "-" + slot.id));
}

export function ObjectCard({ uri }: { uri: string }) {
  const [node, mount] = useState<HTMLDivElement | null>(null);
  const { relationScope } = useObjectActions();
  return <div ref={mount} inert className="markdown-preview cm-md-embed-preview w-max !p-0">
    {node && <Reference key={relationScope + uri} node={node} boardUri={uri} />}
  </div>;
}

function Reference({ node, source = "", editor, boardUri }: {
  node: HTMLElement; source?: string; editor?: ViewRef; boardUri?: string;
}) {
  const { t } = useT();
  const actions = useObjectActions();
  const showToast = useToast();
  const { onContextMenu } = useContextMenu();
  const [prompt, setPrompt] = useState<"width" | "label">();
  const board = !!boardUri;
  function openReference() {
    const host = node.closest(".markdown-preview");
    if (host && !board && ref.kind === "media" && display === "preview") {
      const items = [];
      let index = -1;
      for (const slot of host.querySelectorAll<HTMLElement>("[data-object-source]")) {
        const entry = parseReference(slot.dataset.objectSource ?? "");
        if (entry?.display !== "preview" || entry.ref.kind !== "media") continue;
        if (slot === node) index = items.length;
        items.push(entry.ref);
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
  const [failedToken, setFailedToken] = useState<string>();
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
  const missing = !title && ("uid" in ref || file === null || media === null);
  const unresolved = ref.kind === "media" ? t["gallery.referenceMissing"] : t["issue.brokenRef"];
  const kindLabel = objectKindLabel(t, ref.kind);
  const { task, challenge, progress, capability, artifact } = record ?? {};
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
  ] : record?.detail ? [
    record.detail,
  ] : [kindLabel];
  const metaLine = [...meta, alias && missing ? unresolved : ""].filter(Boolean).join(" · ");
  const excerpt = display === "preview" && objectRegistry[ref.kind].excerpt
    ? file?.excerpt ?? (plainTextExcerpt(record?.detail ?? "", 240) || plainTextExcerpt(record?.body ?? "", 240)) : "";
  const cover = artifact?.cover ? growthCoverUrl(artifact.cover) : null;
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
    writeReference(view, from, to, insert);
    view.focus();
  }
  const rich = display === "preview" && (ref.kind === "canvas" || ref.kind === "pdf" || ref.kind === "note");
  function commands(): MenuItem[] {
    const { navigation, links } = actions.referenceMenu(uri, ref.kind);
    const items: MenuItem[] = [];
    if (editable) {
      if ((rich && file && ref.kind === "canvas") || (display === "preview" && ref.kind === "media")) {
        items.push({ commandId: "size", label: t["blockToolbar.size"], icon: icon(Scaling), onClick: () => setPrompt("width") });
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
  if (rich && file) {
    let resolved: EmbedLoadResult = file.preview ?? { status: "missing" };
    if (ref.kind === "pdf") {
      resolved = pdfDoc ? { status: "ready", data: { kind: "pdf", doc: pdfDoc } }
        : { status: pdf.loaded ? "missing" : "loading" };
    } else if (ref.kind === "note") {
      resolved = { status: "ready", data: { kind: "note", path: file.path, title: file.title, excerpt: file.excerpt ?? "" } };
    }
    return <span className="cm-md-embed-host" onContextMenu={menu}>
      <EmbedCard spec={{ kind: ref.kind, target: uri, label: alias, size: width ? { width } : null }}
        ctx={{ vaultPath: file.root, noteDir: file.root }} resolved={resolved} insideBoard={board}
        labels={embedLabelsFor(t)} editable={false} onOpen={() => void actions.openTarget(uri)}
        leading={icon(objectKindIcon(ref.kind))} heading={alias || title} />
      {prompts}
    </span>;
  }
  if (display === "preview") {
    const label = alias || title || (missing ? unresolved : "…");
    const text = <>
      <span className="md-embed-text-title md-embed-record-title">
        {!seasonRank && <span className="md-embed-record-icon">{icon(objectKindIcon(ref.kind))}</span>}
        <span className="line-clamp-2 break-words">{label}</span>
      </span>
      {seasonRank && (
        <span className="md-embed-season-rank" style={{ color: seasonRankColor(seasonRankIndex).name }}>
          {t[`growth.rank.${SEASON_RANKS[seasonRankIndex].key}`]}
          <span>{t["growth.rank.points"].replace("{points}", String(seasonPoints))}</span>
        </span>
      )}
      {metaLine && <span className="md-embed-text-meta">{metaLine}</span>}
      {excerpt && <span className="md-embed-text-excerpt">{excerpt}</span>}
    </>;
    return (
      <span className="cm-md-embed-host" onContextMenu={menu}>
        <div className="md-embed-frame">
          <div className={`md-embed-card md-embed-card-${ref.kind} md-embed-record`}
            style={ref.kind === "media" ? { width: width ?? 320 } : undefined}>
            {media ? (
              <div className="md-embed-artifact-body !w-full">
                {media.kind === "audio" ? <AudioCover view={media.token} id={media.ref.assetId} className="max-h-72 w-full object-contain"
                  fallback={<Music className="text-secondary" />} /> : failedToken === media.token ? <span className="text-caption text-muted">{t["gallery.previewFailed"]}</span>
                  : <img className="max-h-72 w-full object-contain" src={thumbnail(media.token, media.ref.assetId)}
                      alt={label} draggable={false} onError={() => setFailedToken(media.token)} />}
                <span className="line-clamp-2 break-words text-control">{t[`gallery.${media.kind}`]} · {label}</span>
              </div>
            ) : cover ? (
              <div className="md-embed-artifact-body">
                <span className="md-embed-artifact-cover"><img loading="lazy" src={cover} alt="" /></span>
                <div className="md-embed-record-text md-embed-artifact-text">{text}</div>
              </div>
            ) : seasonRank ? (
              <div className="md-embed-season-body">
                <span className="md-embed-season-badge">
                  <GrowthRankBadge index={seasonRankIndex} className="w-full" />
                </span>
                <div className="md-embed-record-text md-embed-season-text">{text}</div>
              </div>
            ) : (
              <div className="md-embed-text">{text}</div>
            )}
            <button type="button" className="md-embed-open-layer" aria-label={t["embed.open"]}
              data-tooltip={t["embed.open"]}
              onClick={event => { event.stopPropagation(); openReference(); }}
              onMouseDown={event => event.preventDefault()}
              onDoubleClick={event => event.stopPropagation()} />
          </div>
        </div>
        {prompts}
      </span>
    );
  }
  return (
    <><Button type="button" variant="ghost" size="xs"
      className="max-w-full !p-0 !text-body !text-accent align-baseline"
      title={title || unresolved}
      onMouseDown={event => event.preventDefault()}
      onClick={event => { event.stopPropagation(); void actions.openTarget(uri); }}
      onContextMenu={menu}>
      <span className="max-w-full truncate">{alias || title || (missing ? unresolved : "…")}{alias && missing && " · " + unresolved}</span>
    </Button>{prompts}</>
  );
}
