import { documentAddress, libraryId } from "../../lib/api";
import DataIssueIndicator from "../DataIssueIndicator";
import { readIssue } from "../../lib/dataIssues";
import type { DataIssueReason } from "../../shared/models";
import { invalidateNoteEmbeds } from "../embeds/loader";
import { invalidateDiaryArchive } from "../../lib/diaryCache";
import { diaryDateFromPath } from "../../lib/diaryVault";
import { ObjectActions, useObjectActions } from "../../lib/useObjectActions";
import { useVaultLock } from "../../lib/vaultLock";
import { useMarkdownObjects } from "../../lib/useMarkdownObjects";
import ObjectReferences from "../ObjectReferences";
import { documentModules } from "../../lib/documentPreload";
import { startLoad } from "../../lib/loadTiming";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { EditorState, type Text as CMText, Transaction } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { indentUnit, syntaxTreeAvailable } from "@codemirror/language";
import { BookOpen, ChevronLeft, ChevronRight, Pencil, Plus } from "lucide-react";
import { useT } from "../../i18n";
import type { Translation } from "../../i18n/zh";
import { useToast } from "../../lib/toast";
import { useContextMenu } from "../../lib/useContextMenu";
import { useSettings } from "../../lib/settings";
import { createSessionSlot, useTabGuard } from "../../lib/workspace/sessions";
import { useAutosaveTimer } from "../../lib/useAutosave";
import { useTheme } from "../../theme/ThemeProvider";
import { useToolbarContribution, type ToolbarContribution } from "../toolbar/ToolbarProvider";
import { type MenuItem } from "../ContextMenu";
import Button from "../Button";
import EmptyState from "../EmptyState";
import desk from "../Desk.module.css";
import styles from "./NotePage.module.css";
import { ToolbarFileActions, ToolbarGroup, ToolbarSplitButton } from "../ToolbarControls";
import { DropdownMenu, DropdownMenuItem } from "../DropdownMenu";
import RenameModal, { RenameButton } from "../RenameModal";
import SegmentedToggle from "../SegmentedToggle";
import TideLoader from "../TideLoader";
import SaveStatus, { type SaveProgress } from "../SaveStatus";
import {
  buildExtensions, indentCompartment, schemeCompartment, wrapCompartment,
  type EditorOptions,
} from "./cmExtensions";
import CalloutEditorModal from "./CalloutEditorModal";
import { countNestedCallouts } from "./callouts";
import { embedLabelsFor } from "../embeds/EmbedCard";
import { refreshLivePreview, type LivePreviewHooks } from "./livePreview";
import type { FrontmatterCardLabels } from "./FrontmatterCard";
import { type BlockWidgetLabels } from "./blockRender";
import { blockAt, calloutBlockAt, type CalloutBlockRef } from "./blockModel";
import { referenceBlocks } from "./embedBlockModel";
import { containerSession } from "./blockState";
import { calloutBodyInitial, calloutEditor, commitActiveBlock, writeCallout } from "./blockSession";
import { holdContainerDrafts } from "./containers/bind";
import { blockMenuItems, guardBlockMenu } from "./blockMenu";
import { inlineEmbedMenu } from "./blockToolbarActions";
import { inlineEmbedAt } from "./embedBlockModel";
import { serializeEmbedSpec } from "../embeds/model";
import ImageViewer, { type ViewerImage } from "../ImageViewer";
import { imagePathFor } from "./imagePath";
import InsertModal from "./InsertModal";
import { applyInsertContent, insertTypes, type InsertContent, type InsertDialogKind, type InsertKind } from "./insertContent";
import { editorContextActions } from "./editorContextActions";
import OutlineCard, { type OutlineItem } from "./OutlineCard";
import { createOutlineScroll, headingScrollTop, viewportCenter } from "./outlineScroll";
import { useBlockToolbar } from "./BlockToolbar";
import { editorScrollbar } from "./editorScrollbar";
import { toggleTaskInSource } from "./taskToggle";
import { normalizePath } from "../../lib/paths";
import { resolveRelativeLink } from "../../lib/linkResolver";
import { shortcutTitle } from "../../lib/useShortcuts";
import { SHORTCUT_EVENT, type ShortcutEventDetail } from "../../shared/shortcuts";
import { splitFrontmatter } from "../../shared/frontmatter";

// Reading view pulls in markdown-it, KaTeX and highlight.js — load it the
// first time the user switches to read mode.
const MarkdownPreview = lazy(documentModules.preview);

type EditorMode = "edit" | "read";

interface CalloutDraft {
  view: EditorView;
  doc: CMText;
  block: CalloutBlockRef;
  body: string;
  extensions: (onSave: () => void) => ReturnType<typeof buildExtensions>;
}

interface InsertRequest {
  outer: EditorView;
  view: EditorView;
  doc: CMText;
  pos: number;
  fromReading: boolean;
  returnFocus?: HTMLElement;
  release?: () => void;
}

interface InsertOptions {
  pos?: number;
  kind?: InsertKind;
  fromReading?: boolean;
}

function insertSelectionEnd(view: EditorView): number {
  const { from, to } = view.state.selection.main;
  return to > from && view.state.doc.lineAt(to).from === to ? to - 1 : to;
}

function insertMenuItems(t: Translation, choose: (kind: InsertKind) => void, allowCallout: boolean): MenuItem[] {
  return insertTypes(false, allowCallout, true).map(({ kind, label, icon: Icon }) => ({
    label: t[label], icon: <Icon size={14} />, onClick: () => choose(kind),
  }));
}

interface Props {
  vaultPath: string;
  notePath: string;
  title: string;
  focused: boolean;
  parked?: boolean;
  toolbarScope: string;
  /** Tab chrome; omitted in embedded mode. */
  splitOpen?: boolean;
  onToggleSplit?: () => void;
  /** Diary tabs only: flip to the nearest written entry on either side. */
  diaryNeighbors?: {
    previous: { date: string | null; onOpen: () => void };
    next: { date: string | null; onOpen: () => void };
  };
  toolbarTitle?: React.ReactNode;
  /** Diary tabs only: open the display-name rename dialog. */
  onRenameDiary?: () => void;
  /** Diary editors hide note/canvas insert targets (no note index / canvases). */
  isDiary?: boolean;
  onNoteGone: (path: string) => void;
  onNoteRenamed?: (newPath: string, newTitle: string) => void;
  onOpenNoteLink: (target: string) => void;
  /** Inline editor inside a module page: no tab chrome, no rename. */
  embedded?: boolean;
  /** Unscrolled space below the last block, excluding the editor's end padding. */
  onBottomSpaceChange?: (space: number) => void;
  /** Overrides the default_view setting for a new note. */
  initialMode?: EditorMode;
  /** Allows the inline title rename in tab mode. */
}

const norm = normalizePath;

const PREVIEW_HEADING_SEL = ".markdown-preview :is(h1, h2, h3, h4, h5, h6)[data-source-line]";

// ATX headings of the source document, skipping fenced code blocks. Order
// matches the rendered headings in MarkdownPreview, so index i in the source
// list is the same heading as element i in the preview DOM. Takes an iterator
// of lines so CM documents can be scanned without materializing them as one
// string first.
interface SourceHeading { line: number; level: number; text: string }
function sourceHeadings(lines: Iterable<string>): SourceHeading[] {
  const out: SourceHeading[] = [];
  let fence = false;
  let n = 0;
  for (const text of lines) {
    n++;
    if (/^\s*(```|~~~)/.test(text)) fence = !fence;
    if (fence) continue;
    const m = /^(#{1,6})\s+(.*)$/.exec(text);
    if (m) {
      out.push({
        line: n,
        level: m[1].length,
        // Drop optional closing hashes and inline marks for display
        text: m[2].replace(/\s+#+$/, "").replace(/[*_~=`$]+/g, "").trim(),
      });
    }
  }
  return out;
}

const sourceHeadingLines = (doc: CMText): number[] => sourceHeadings(doc.iterLines()).map((h) => h.line);

// Edit-mode outline items: id = 1-based line number (jump target)
const outlineItemsOf = (lines: Iterable<string>): OutlineItem[] =>
  sourceHeadings(lines).map((h) => ({ id: String(h.line), level: h.level, text: h.text }));

const sameOutline = (a: OutlineItem[], b: OutlineItem[]): boolean =>
  a.length === b.length && a.every((it, i) => it.id === b[i].id && it.level === b[i].level && it.text === b[i].text);

interface ScrollAnchor {
  // Index of the heading at/above the viewport center, in document order.
  section: number; // -1 = no heading above the viewport center
  headingLine?: number; // 1-based source line of that heading (edit mode)
  sourceSection?: { fromLine: number; toLine: number | null };
  frac: number; // 0..1 progress of the viewport center within that heading's section
  ratio: number; // scrollTop ratio, fallback when the note has no matching section
  token: string | null; // visible text at the center — the exact cross-mode anchor
}

type EditScrollTarget = { pos: number } | { scrollTop: number };

const WORD_CHAR = /[\p{L}\p{N}]/u;

// First run of word characters (≥4) at/after `from`. Markdown syntax breaks
// runs, so the result is plain text that exists verbatim in both the source
// and the rendered HTML — used to line up the two modes at the same words.
function textTokenAt(text: string, from: number, maxLen = 24): string | null {
  const limit = Math.min(text.length, Math.max(0, from) + 240);
  let i = Math.max(0, from);
  while (i < limit) {
    if (!WORD_CHAR.test(text[i])) { i++; continue; }
    let j = i;
    while (j < limit && WORD_CHAR.test(text[j])) j++;
    if (j - i >= 4) return text.slice(i, Math.min(j, i + maxLen));
    i = j;
  }
  return null;
}

// Text node under a viewport point (Chromium ships both APIs; use either)
function caretTextAt(x: number, y: number): { node: Text; offset: number } | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  const pos = doc.caretPositionFromPoint?.(x, y);
  if (pos) return pos.offsetNode instanceof Text ? { node: pos.offsetNode, offset: pos.offset } : null;
  const range = doc.caretRangeFromPoint?.(x, y);
  if (range && range.startContainer instanceof Text) {
    return { node: range.startContainer, offset: range.startOffset };
  }
  return null;
}

// Nearest literal occurrence on either side of the estimated offset.
function nearestTokenIndex(text: string, token: string, estimate: number): number | null {
  const before = text.lastIndexOf(token, estimate);
  const after = text.indexOf(token, estimate);
  if (before < 0) return after < 0 ? null : after;
  return after < 0 || estimate - before <= after - estimate ? before : after;
}

function editScrollTarget(view: EditorView, anchor: ScrollAnchor): EditScrollTarget {
  const { doc } = view.state;
  const scroller = view.scrollDOM;
  const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
  // Stay at the top when switching near the start, rather than centering a
  // matching word and scrolling away from content already in view.
  if (anchor.ratio === 0) return { scrollTop: 0 };

  const section = anchor.sourceSection;
  const fromLine = section?.fromLine ?? 1;
  const toLine = section?.toLine ?? null;
  const hasSection = !!section && fromLine <= doc.lines
    && (toLine === null || (toLine > fromLine && toLine <= doc.lines));
  const sectionFrom = hasSection ? doc.line(fromLine).from : 0;
  const sectionTo = hasSection && toLine !== null ? doc.line(toLine).from : doc.length;
  const frac = hasSection ? anchor.frac : anchor.ratio;

  if (anchor.token) {
    // Try near the estimate first; avoid copying and searching an enormous
    // unheaded note in one go. A full search is safe for a small section.
    const estimate = sectionFrom + Math.round(frac * (sectionTo - sectionFrom));
    const radius = 8192;
    const from = sectionTo - sectionFrom <= radius * 2 ? sectionFrom : Math.max(sectionFrom, estimate - radius);
    const to = sectionTo - sectionFrom <= radius * 2 ? sectionTo : Math.min(sectionTo, estimate + radius);
    const local = nearestTokenIndex(doc.sliceString(from, to), anchor.token, estimate - from);
    if (local !== null) return { pos: from + local };
  }

  if (hasSection) {
    const start = view.lineBlockAt(sectionFrom).top;
    const end = toLine === null ? view.lineBlockAt(doc.length).bottom : view.lineBlockAt(sectionTo).top;
    // Go straight to the block at the estimated section height, not via the
    // heading. Let CodeMirror measure and center that block's position.
    const block = view.lineBlockAtHeight(start + frac * Math.max(0, end - start));
    return { pos: block.from };
  }
  return { scrollTop: anchor.ratio * maxScroll };
}

// Content-coordinate top of the visible occurrence of `token` in a rendered
// section closest to the fractional estimate, skipping folded (laid-out-less)
// content
function nearestRenderedTokenTop(
  container: HTMLElement,
  sectionStart: Element,
  sectionEnd: Element | null,
  token: string,
  estimateC: number,
  containerTop: number,
  scrollTop: number,
): number | null {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  let bestTop: number | null = null;
  let bestDist = Infinity;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    if (!(sectionStart.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
    if (sectionEnd && (text.compareDocumentPosition(sectionEnd) & Node.DOCUMENT_POSITION_FOLLOWING) === 0) break;
    const parent = text.parentElement;
    if (!parent || parent.getClientRects().length === 0) continue;
    const value = text.nodeValue ?? "";
    for (let i = value.indexOf(token); i !== -1; i = value.indexOf(token, i + 1)) {
      const range = document.createRange();
      range.setStart(text, i);
      range.setEnd(text, i + token.length);
      const r = range.getBoundingClientRect();
      if (r.height === 0) continue;
      const top = r.top - containerTop + scrollTop;
      const d = Math.abs(top - estimateC);
      if (d < bestDist) { bestDist = d; bestTop = top; }
    }
  }
  return bestTop;
}

const useNoteSession = createSessionSlot<{
  mode?: EditorMode;
  anchor?: number;
  head?: number;
  scrollTop?: number;
}>(() => ({}));

export default function NoteEditor(props: Props) {
  const actions = useObjectActions();
  const lock = useVaultLock();
  if (lock.isLocked(props.vaultPath)) return null;
  const publicNote = !props.isDiary && !actions.isDiaryRoot(props.vaultPath);
  // Scope navigation to this editor, including callout editors and portals.
  return (
    <ObjectActions.Provider value={publicNote ? actions : { ...actions, ...actions.privateNavigation }}>
      <NoteContent {...props} publicNote={publicNote} />
    </ObjectActions.Provider>
  );
}

function NoteContent({
  publicNote,
  vaultPath,
  notePath,
  title,
  focused,
  parked = false,
  toolbarScope,
  splitOpen,
  onToggleSplit,
  diaryNeighbors,
  toolbarTitle,
  onRenameDiary,
  isDiary = false,
  onNoteGone,
  onNoteRenamed,
  onOpenNoteLink,
  embedded = false,
  onBottomSpaceChange,
  initialMode,
}: Props & { publicNote: boolean }) {
  const { t } = useT();
  const editorScrollLabelRef = useRef(t["editor.scrollbar"]);
  editorScrollLabelRef.current = t["editor.scrollbar"];
  const showToast = useToast();
  const objects = useMarkdownObjects(true);
  const referenceRoot = useRef<HTMLDivElement>(null);
  function openLink(url: string) {
    if (/^(https?:|mailto:)/i.test(url)) { void window.desktop.openUrl(url); return; }
    if (!/^island:/i.test(url)) {
      if (/\.md$/i.test(url)) onOpenNoteLink(resolveRelativeLink(url, notePathRef.current));
      return;
    }
    objects.follow(url);
  }
  const { onContextMenu } = useContextMenu();
  const viewRef = useRef<EditorView | null>(null);
  const deferredEditor = useRef<(() => void) | null>(null);
  const ensureEditor = useCallback(() => {
    deferredEditor.current?.();
    return viewRef.current;
  }, []);
  const [previewPath, setPreviewPath] = useState("");
  const previewTiming = useRef<(() => void) | null>(null);
  const previewMounted = useCallback(() => {
    previewTiming.current?.();
    previewTiming.current = null;
    setPreviewPath(notePath);
  }, [notePath]);
  const [calloutDraft, setCalloutDraft] = useState<CalloutDraft | null>(null);
  const [insertDialog, setInsertDialog] = useState<{ request: InsertRequest; kind?: InsertDialogKind } | null>(null);
  const insertRequestRef = useRef<InsertRequest | null>(null);
  const [insertMenuOpen, setInsertMenuOpen] = useState(false);
  const insertMenuRequest = useRef<InsertRequest | null>(null);
  const insertMenuAnchor = useRef<HTMLSpanElement>(null);
  const insertOpen = insertDialog !== null;
  const pendingReadInsert = useRef<{ request: InsertRequest; content: InsertContent } | null>(null);

  const captureInsertRequest = useCallback((outer: EditorView, view: EditorView, options?: InsertOptions) => {
    if (insertRequestRef.current || viewRef.current !== outer || !outer.dom.isConnected) return;
    if (!view.dom.isConnected) return;
    const active = containerSession(view.state);
    const draft = active && view.contentDOM.querySelector(`[data-block-editor="${active.id}"]`);
    const focusedElement = document.activeElement;
    const request: InsertRequest = {
      outer, view, doc: view.state.doc, pos: options?.pos ?? insertSelectionEnd(view),
      fromReading: options?.fromReading ?? false,
      returnFocus: focusedElement instanceof HTMLElement && view.dom.contains(focusedElement) ? focusedElement : undefined,
      release: options?.fromReading ? undefined : holdContainerDrafts(draft || view.dom),
    };
    return request;
  }, []);

  const releaseInsertRequest = useCallback((request: InsertRequest) => {
    if (!request.fromReading && viewRef.current === request.outer && request.view.dom.isConnected
      && !request.view.dom.contains(document.activeElement)) {
      const session = containerSession(request.view.state);
      if (request.returnFocus?.isConnected) request.returnFocus.focus({ preventScroll: true });
      else if (!session) request.view.focus();
    }
    request.release?.();
  }, []);

  const closeInsertDialog = useCallback((request: InsertRequest) => {
    if (insertRequestRef.current !== request) return;
    insertRequestRef.current = null;
    setInsertDialog(null);
    releaseInsertRequest(request);
  }, [releaseInsertRequest]);

  const closeInsertMenu = useCallback((restoreFocus = true) => {
    const request = insertMenuRequest.current;
    insertMenuRequest.current = null;
    setInsertMenuOpen(false);
    if (request && restoreFocus) releaseInsertRequest(request);
    else request?.release?.();
  }, [releaseInsertRequest]);

  const applyInsert = useCallback((request: InsertRequest, content: InsertContent, pos: number) => {
    const { view, outer, doc } = request;
    if (viewRef.current !== outer || !view.dom.isConnected || view.state.doc !== doc) {
      showToast(t["insert.positionUnavailable"], "error");
      return;
    }
    view.dispatch({ selection: { anchor: pos } });
    commitActiveBlock(view, false, true);
    applyInsertContent(view, view.state.selection.main.head, content, view === outer);
  }, [showToast, t]);

  const handleEditorMouseDownCapture = useCallback((e: React.MouseEvent) => {
    const view = viewRef.current;
    if (!view || e.button !== 0 || !containerSession(view.state)) return;
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (target.closest("[data-subeditor], [data-container-edit]")) return;
    if (target.closest("button, a, input, textarea, select, [data-menu-root]")) return;
    const blockEl = target.closest<HTMLElement>("[data-block-kind]");
    if (blockEl) {
      if (blockEl.dataset.blockKind === "embed") commitActiveBlock(view, false);
      return;
    }
    const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
    if (pos == null) return;
    e.preventDefault();
    view.dispatch({ selection: { anchor: pos } });
    commitActiveBlock(view, false, true);
    view.focus();
  }, []);

  const { values: settings, ready: settingsReady, get: getSetting } = useSettings();
  const { resolvedMode } = useTheme();
  const session = useNoteSession();
  const [mode, setMode] = useState<EditorMode>(session.mode ?? initialMode ?? "read");
  const [blockOpen, setBlockOpen] = useState(false);
  useEffect(() => {
    const request = insertMenuRequest.current;
    if (request && (!focused || request.fromReading !== (mode === "read"))) closeInsertMenu(false);
  }, [closeInsertMenu, focused, mode]);
  const [pendingEditFor, setPendingEditFor] = useState<string | null>(null);
  const preparingEdit = mode === "read" && pendingEditFor === notePath;
  // Returning from the journal index restores the same editing session,
  // including the mode that owns the saved scroll position. initialMode
  // applies only to a fresh page and takes precedence over default_view.
  const defaultViewAppliedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!settingsReady || defaultViewAppliedFor.current === notePath) return;
    defaultViewAppliedFor.current = notePath;
    pendingReadInsert.current = null;
    setPendingEditFor(null);
    setMode(session.mode ?? initialMode ?? getSetting("default_view"));
  }, [notePath, settingsReady, getSetting, initialMode, session]);
  const [ready, setReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState<DataIssueReason>();
  const [readAttempt, setReadAttempt] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [saveProgress, setSaveProgress] = useState<SaveProgress>(null);
  const [docText, setDocText] = useState("");
  // Edit-mode outline: heading items derived from the live CM document
  const [editOutline, setEditOutline] = useState<OutlineItem[]>([]);
  // Heading whose line sits at the center of the edit viewport (outline highlight)
  const [editActiveId, setEditActiveId] = useState<string | null>(null);
  const [editOutlineScroll] = useState(createOutlineScroll);

  const mountRef = useRef<HTMLDivElement>(null);
  const crlfRef = useRef(false);
  const libraryRevisionRef=useRef<string | undefined>(undefined);
  const diaryRevisionRef = useRef<string | undefined>(undefined);
  const dirtyRef = useRef(false);
  const revision = useRef(0);
  const { schedule: scheduleSaveTimer, cancel: cancelSaveTimer } = useAutosaveTimer();
  const saveNowRef = useRef<() => Promise<boolean>>(() => Promise.resolve(false));
  const saveInFlight = useRef<Promise<boolean> | null>(null);
  const renamingFile = useRef(false);
  const notePathRef = useRef(notePath);
  notePathRef.current = notePath;
  const previewScrollRef = useRef<HTMLDivElement | null>(null);
  const scrollAnchorRef = useRef<ScrollAnchor>({ section: -1, frac: 0, ratio: 0, token: null });
  // Read at widget-render time so a language switch updates the toolbox
  // without rebuilding the editor view
  const embedLabels = useMemo(() => embedLabelsFor(t), [t]);
  const embedLabelsRef = useRef(embedLabels);
  embedLabelsRef.current = embedLabels;
  const blockLabelsRef = useRef<BlockWidgetLabels>({
    codeLines: (count) => `${count} lines`,
  });
  blockLabelsRef.current = {
    codeLines: (count) => t["blockCode.lines"].replace("{count}", String(count)),
  };
  const frontmatterLabelsRef = useRef<FrontmatterCardLabels>({ title: "", viewSource: "" });
  frontmatterLabelsRef.current = {
    title: t["editor.frontmatter.title"],
    viewSource: t["editor.frontmatter.viewSource"],
  };
  const showFrontmatterRef = useRef(settings.show_frontmatter);
  showFrontmatterRef.current = settings.show_frontmatter;
  // Read lazily when a callout body editor is created
  const editorOptionsRef = useRef<EditorOptions>({
    dark: true,
    indentWidth: 2,
    lineWrapping: true,
  });
  editorOptionsRef.current = {
    dark: resolvedMode === "dark",
    indentWidth: getSetting("indent_width"),
    lineWrapping: getSetting("line_wrapping"),
  };
  const assetContext = useMemo(
    () => ({ vaultPath, noteDir: notePath.replace(/\\/g, "/").split("/").slice(0, -1).join("/") }),
    [vaultPath, notePath],
  );

  // The image viewer is owned here so read-mode images (plain DOM) and
  // edit-mode embed cards (separate React roots) share one dialog per pane.
  const [viewer, setViewer] = useState<{ images: ViewerImage[]; index: number } | null>(null);
  const openViewer = useCallback(
    (image: ViewerImage, images?: ViewerImage[], index?: number) => {
      const list = images && images.length > 0 ? images : [image];
      setViewer({
        images: list,
        index: Math.max(0, Math.min(index ?? 0, list.length - 1)),
      });
    },
    [],
  );
  const openViewerRef = useRef(openViewer);
  openViewerRef.current = openViewer;
  const openSingleViewer = useCallback(
    (image: ViewerImage) => openViewerRef.current(image),
    [],
  );
  useEffect(() => {
    setViewer(null);
  }, [notePath, mode]);

  // Capture where the viewport is. Pixel offsets don't survive the mode swap
  // (rendered and source layouts have different heights), so the anchor is a
  // section index + in-section fraction PLUS the visible text at the vertical
  // center; the token is preferred on restore because it puts the same words
  // on the center line in the other mode. Must key off the CURRENT mode — the
  // editor view stays mounted (hidden) while reading, so element existence
  // can't tell the modes apart.
  const captureScrollAnchor = useCallback((from: EditorMode) => {
    const ratioOf = (el: HTMLElement) =>
      el.scrollHeight > el.clientHeight ? el.scrollTop / (el.scrollHeight - el.clientHeight) : 0;
    const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
    if (from === "edit") {
      const view = viewRef.current;
      if (!view) return;
      const doc = view.state.doc;
      const heads = sourceHeadingLines(doc);
      const scroller = view.scrollDOM;
      // documentTop is the doc start in viewport coords (negative when
      // scrolled down); block .top is doc-relative — the difference maps the
      // viewport center into the document's pixel space
      const rect = scroller.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const centerDocY = centerY - view.documentTop;
      let h = -1;
      for (let i = 0; i < heads.length; i++) {
        if (view.lineBlockAt(doc.line(heads[i]).from).top <= centerDocY) h = i;
        else break;
      }
      let frac = 0;
      if (h >= 0) {
        const endLineNo = h + 1 < heads.length ? heads[h + 1] : doc.lines;
        const sTop = view.lineBlockAt(doc.line(heads[h]).from).top;
        const eTop = view.lineBlockAt(doc.line(endLineNo).from).top;
        frac = clamp01((centerDocY - sTop) / Math.max(1, eTop - sTop));
      }
      const centerPos = view.posAtCoords({ x: centerX, y: centerY });
      const token = centerPos != null ? textTokenAt(doc.sliceString(centerPos, centerPos + 240), 0) : null;
      scrollAnchorRef.current = {
        section: h, headingLine: h >= 0 ? heads[h] : undefined, frac, ratio: ratioOf(scroller), token,
      };
    } else {
      const container = previewScrollRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const ctop = container.scrollTop;
      // rect diff + scrollTop → element position in content coordinates
      const contentTopOf = (el: HTMLElement) => el.getBoundingClientRect().top - rect.top + ctop;
      const centerC = ctop + container.clientHeight / 2;
      // Index into ALL headings (not just visible ones): the index must mean
      // the same heading in edit mode. Headings inside collapsed fold bodies
      // have no box, so they can't be picked as the center's section.
      const allHeads = Array.from(container.querySelectorAll<HTMLElement>(PREVIEW_HEADING_SEL));
      let h = -1;
      let sectionEnd = allHeads.length;
      let startC = 0;
      let endC = container.scrollHeight;
      for (let i = 0; i < allHeads.length; i++) {
        const el = allHeads[i];
        if (el.getClientRects().length === 0) continue;
        const top = contentTopOf(el);
        if (top > centerC) {
          sectionEnd = i;
          endC = top;
          break;
        }
        h = i;
        startC = top;
      }
      const frac = clamp01((centerC - startC) / Math.max(1, endC - startC));
      const caret = caretTextAt(rect.left + rect.width / 2, rect.top + rect.height / 2);
      // Only trust text that belongs to the note (the outline overlay can
      // cover the center point in a narrow pane)
      const token = caret && container.contains(caret.node)
        ? textTokenAt(caret.node.nodeValue ?? "", caret.offset)
        : null;
      const lineOf = (el: HTMLElement) => {
        const line = Number(el.dataset.sourceLine);
        return Number.isSafeInteger(line) && line >= 1 ? line : null;
      };
      const fromLine = h >= 0 ? lineOf(allHeads[h]) : 1;
      const endHead = allHeads[sectionEnd];
      const toLine = endHead ? lineOf(endHead) : null;
      const sourceSection = (h >= 0 || endHead) && fromLine !== null && (!endHead || toLine !== null)
        ? { fromLine, toLine } : undefined;
      scrollAnchorRef.current = { section: h, sourceSection, frac, ratio: ratioOf(container), token };
    }
  }, []);

  const copyDiaryRecovery = useCallback((file: string) => {
    void window.desktop.readNote(documentAddress(file)).then((note) => {
      if (typeof note.diaryRecovery === "string") return navigator.clipboard.writeText(note.diaryRecovery);
    }).catch(() => showToast(t["menu.clipboardFailed"], "error"));
  }, [showToast, t]);

  const doSave = useCallback(async (): Promise<boolean> => {
    cancelSaveTimer();
    const view = viewRef.current;
    if (!view) return false;
    if (containerSession(view.state)) {
      if (dirtyRef.current) {
        scheduleSaveTimer(() => { void saveNowRef.current(); }, getSetting("autosave_delay"));
      }
      return false;
    }
    if (!dirtyRef.current) return saveInFlight.current ?? true;
    const savedPath = notePathRef.current;
    let content = view.state.doc.toString();
    if (crlfRef.current) content = content.replace(/\n/g, "\r\n");
    // Clear the flag before the await — edits made during the write schedule
    // a fresh save instead of being silently swallowed
    dirtyRef.current = false;
    setDirty(false);
    setSaveProgress("saving");
    const pending = (saveInFlight.current ?? Promise.resolve())
      .then(() => {
        if(notePathRef.current!==savedPath)throw Error("DOCUMENT_CHANGED_DURING_SAVE");
        return window.desktop.saveNote(documentAddress(savedPath), content, diaryRevisionRef.current,libraryRevisionRef.current);
      })
      .then((saved) => {
        if (!publicNote) {
          const date = diaryDateFromPath(savedPath);
          invalidateDiaryArchive(vaultPath, date ? Number(date.slice(0, 4)) : undefined);
        }
        if(notePathRef.current!==savedPath)return false;
        libraryRevisionRef.current=saved.libraryRevision;
        diaryRevisionRef.current = saved.diaryRevision ?? undefined;
        if (publicNote) invalidateNoteEmbeds();
        if (saveInFlight.current === pending) setSaveProgress(new Date());
        return true;
      })
      .catch((error: unknown) => {
        if (saveInFlight.current !== pending || notePathRef.current!==savedPath) return false;
        setSaveProgress("failed");
        dirtyRef.current = true;
        setDirty(true);
        const message = String(error);
        if (message.includes("VAULT_LOCKED")) {
          showToast(t["private.vaultLockedError"], "error");
        } else if (message.includes("DIARY_SYNC_CONFLICT")) {
          showToast(t["editor.diarySyncConflict"], {
            type: "error",
            duration: 12_000,
            action: {
              label: t["menu.copy"],
              onClick: () => copyDiaryRecovery(savedPath),
            },
          });
        } else if (!renamingFile.current && /ENOENT|NOTE_NOT_FOUND/i.test(message)) {
          showToast(t["editor.noteDeleted"], "error");
          onNoteGone(savedPath);
        } else {
          showToast(t["common.saveFailed"], "error");
        }
        return false;
      })
      .finally(() => { if (saveInFlight.current === pending) saveInFlight.current = null; });
    saveInFlight.current = pending;
    return pending;
  }, [publicNote, vaultPath, cancelSaveTimer, copyDiaryRecovery, getSetting, onNoteGone, scheduleSaveTimer, showToast, t]);

  useEffect(() => {
    saveNowRef.current = doSave;
  }, [doSave]);

  const tabSession = useTabGuard(dirty || saveProgress === "saving" || blockOpen, {
    revision: () => revision.current,
    pending: () => dirtyRef.current || !!saveInFlight.current
      || !!(viewRef.current && containerSession(viewRef.current.state)),
    prepare: async () => {
      const view = viewRef.current;
      if (!view || renamingFile.current) return false;
      if (containerSession(view.state)) commitActiveBlock(view, false, true);
      if (containerSession(view.state)) return false;
      const saved = await saveNowRef.current();
      return saved ? true : "discard";
    },
  });

  // A parked block must transfer its buffer to the main document before autosave.
  useEffect(() => {
    const view = viewRef.current;
    if (parked && view && containerSession(view.state)) {
      commitActiveBlock(view, false, true);
    }
  }, [parked]);

  // The delay is read per edit so a settings change never rebuilds the editor.
  const scheduleSave = useCallback(() => {
    revision.current++;
    dirtyRef.current = true;
    setDirty(true);
    scheduleSaveTimer(() => { void saveNowRef.current(); }, getSetting("autosave_delay"));
  }, [getSetting, scheduleSaveTimer]);

  // ---- Editor lifecycle ----

  // Wait for the lazy preview to commit. Early editing actions can claim
  // the same one-shot initializer synchronously.
  useLayoutEffect(() => {
    if (!ready || !deferredEditor.current) return;
    if (mode === "edit") {
      ensureEditor();
      return;
    }
    if (previewPath !== notePath || parked) return;
    const idle = window.requestIdleCallback(() => ensureEditor(), { timeout: 1500 });
    return () => window.cancelIdleCallback(idle);
  }, [mode, ready, notePath, previewPath, parked, ensureEditor]);

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setPreviewPath("");
    previewTiming.current = mode === "read" ? startLoad("note.preview") : null;
    setLoadFailed(undefined);
    setSaveProgress(null);
    setDirty(false);
    dirtyRef.current = false;
    setDocText("");
    setEditOutline([]);

    (async () => {
      let note: Awaited<ReturnType<typeof window.desktop.readNote>>;
      try {
        const finish = startLoad("note.read");
        note = await window.desktop.readNote(documentAddress(notePath));
        finish();
      } catch (error) {
        if (cancelled) return;
        setLoadFailed(readIssue(error));
        return;
      }
      if (cancelled || !mountRef.current) return;
      crlfRef.current = note.content.includes("\r\n");
      libraryRevisionRef.current=note.libraryRevision;
      diaryRevisionRef.current = note.diaryRevision ?? undefined;
      if (typeof note.diaryRecovery === "string") {
        showToast(t["editor.diarySyncRecovery"], {
          type: "info",
          duration: 12_000,
          action: {
            label: t["menu.copy"],
            onClick: () => copyDiaryRecovery(notePath),
          },
        });
      }
      setDocText(note.content);
      deferredEditor.current = () => initialize(note);
      setReady(true);
    })();

    function initialize(note: Awaited<ReturnType<typeof window.desktop.readNote>>) {
      const mount = mountRef.current;
      if (cancelled || !mount || viewRef.current) return;
      deferredEditor.current = null;
      const finish = startLoad("note.editor");
      setEditOutline(outlineItemsOf(note.content.split("\n")));
      // With the frontmatter rendered as a card, a caret at position 0 would
      // sit invisibly above it and the first keystroke would corrupt the
      // block. Start with the caret on the first body line instead;
      // frontmatter-only notes keep position 0, which the card treats as
      // outside so it stays visible.
      const normalizedDoc = note.content.replace(/\r\n?/g, "\n");
      const bodyStart = splitFrontmatter(normalizedDoc).raw.length;
      const initialAnchor = showFrontmatterRef.current
        && bodyStart > 0 && bodyStart < normalizedDoc.length
        ? bodyStart
        : null;
      const pasteImage = async (file: File): Promise<string | null> => {
        try {
          const ext = (file.type.split("/")[1] || "png").replace("jpeg", "jpg");
          const buf = await file.arrayBuffer();
          const ref = await window.desktop.saveAttachment(vaultPath, ext, buf);
          const target = await imagePathFor(ref, vaultPath, notePath);
          return `![[${target}]]`;
        } catch {
          showToast(t["editor.pasteImageFailed"], "error");
          return null;
        }
      };
      const baseHooks: LivePreviewHooks = {
        onSave: () => saveNowRef.current(),
        onOpenLink: openLink,
        onOpenImage: openSingleViewer,
        assetCtx: assetContext,
        embedLabels: () => embedLabelsRef.current,
        blockLabels: () => blockLabelsRef.current,
        frontmatterCardLabels: () => showFrontmatterRef.current ? frontmatterLabelsRef.current : null,
        onToggleTask: (taskIndex) => handleToggleTask(taskIndex),
      };
      const openCallout = (view: EditorView, from: number) => {
        if (viewRef.current !== view) return;
        if (containerSession(view.state)) {
          view.dispatch({ selection: { anchor: from } });
          commitActiveBlock(view, false, true);
          from = view.state.selection.main.head;
        }
        const block = calloutBlockAt(view.state, from);
        if (!block) return;
        setCalloutDraft({
          view, block, doc: view.state.doc, body: calloutBodyInitial(view, block),
          extensions: (onSave) => buildExtensions({
            ...baseHooks,
            ...objects.hooks,
            frontmatterCardLabels: undefined,
            onToggleTask: undefined,
            onSave,
            onPasteImage: pasteImage,
          }, editorOptionsRef.current),
        });
      };
      const view = new EditorView({
        parent: mount,
        state: EditorState.create({
          doc: note.content,
          ...(session.anchor != null ? { selection: {
            anchor: Math.min(session.anchor, normalizedDoc.length),
            head: Math.min(session.head ?? session.anchor, normalizedDoc.length),
          } } : initialAnchor != null ? { selection: { anchor: initialAnchor } } : {}),
          extensions: [
            ...(objects.enabled ? [referenceBlocks.of(objects.follow)] : []),
            ...buildExtensions({
              ...baseHooks,
              onSave: () => saveNowRef.current(),
              onPasteImage: pasteImage,
              ...objects.hooks,
            }, {
              dark: editorOptionsRef.current.dark,
              indentWidth: editorOptionsRef.current.indentWidth,
              lineWrapping: editorOptionsRef.current.lineWrapping,
            }),
            calloutEditor.of(openCallout),
            EditorState.transactionFilter.of((transaction) => {
              if (!transaction.docChanged || transaction.annotation(Transaction.remote)
                || transaction.isUserEvent("undo") || transaction.isUserEvent("redo")) return transaction;
              const next = transaction.newDoc.toString();
              if (!/>[^\n]*>[\t ]*\[!/.test(next)) return transaction;
              if (countNestedCallouts(next) <= countNestedCallouts(transaction.startState.doc.toString())) return transaction;
              queueMicrotask(() => showToast(t["blockCallout.noNesting"], "error"));
              return [];
            }),
            editorScrollbar(() => editorScrollLabelRef.current),
            EditorView.updateListener.of((u) => {
              if (!!containerSession(u.startState) !== !!containerSession(u.state)) {
                setBlockOpen(!!containerSession(u.state));
              }
              if (!u.docChanged) return;
              editOutlineScroll.invalidate();
              // Keep the edit-mode outline in sync. Only an edit that touches
              // heading syntax, a fence marker, a line start or an existing
              // heading line can change the heading set — skip the full scan
              // for ordinary typing.
              let headingsMayChange = false;
              u.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
                if (headingsMayChange) return;
                const removed = u.startState.doc.sliceString(fromA, toA);
                const line = u.startState.doc.lineAt(fromA);
                headingsMayChange =
                  /[\n#`~]/.test(inserted.toString()) ||
                  /[\n#`~]/.test(removed) ||
                  /^#{1,6}\s/.test(line.text) ||
                  // Un-indenting an already-"#"-prefixed line promotes it
                  (fromA === line.from && line.text.includes("#"));
              });
              if (headingsMayChange) {
                const nextOutline = outlineItemsOf(u.state.doc.iterLines());
                setEditOutline((prev) => (sameOutline(prev, nextOutline) ? prev : nextOutline));
              }
              // Programmatic doc swaps (external reload) carry the remote
              // annotation — they must not feed back into autosave
              const allRemote = u.transactions.every((tr) => tr.annotation(Transaction.remote) === true);
              if (allRemote) return;
              scheduleSave();
            }),
          ],
        }),
      });
      if (cancelled) {
        view.destroy();
        return;
      }
      viewRef.current = view;
      finish();
    }

    return () => {
      cancelled = true;
      deferredEditor.current = null;
      const view = viewRef.current;
      setCalloutDraft(null);
      const request = insertRequestRef.current;
      if (request?.outer === view) {
        insertRequestRef.current = null;
        request.release?.();
        setInsertDialog(null);
      }
      if (insertMenuRequest.current?.outer === view) {
        insertMenuRequest.current?.release?.();
        insertMenuRequest.current = null;
        setInsertMenuOpen(false);
      }
      if (pendingReadInsert.current?.request.outer === view) pendingReadInsert.current = null;
      if (view && containerSession(view.state)) commitActiveBlock(view, false);
      if (!tabSession?.disposed) void saveNowRef.current();
      view?.destroy();
      viewRef.current = null;
      cancelSaveTimer();
    };
  }, [cancelSaveTimer, editOutlineScroll, notePath, scheduleSave, readAttempt]);

  // Editor scheme/indent/wrap follow the live settings without a rebuild
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        schemeCompartment.reconfigure(EditorView.darkTheme.of(resolvedMode === "dark")),
        indentCompartment.reconfigure(indentUnit.of(" ".repeat(settings.indent_width))),
        wrapCompartment.reconfigure(settings.line_wrapping ? EditorView.lineWrapping : []),
      ],
    });
  }, [resolvedMode, settings.indent_width, settings.line_wrapping]);

  // The frontmatter card is built by live preview; toggle it without
  // recreating the editor when the setting changes.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: refreshLivePreview.of(null) });
  }, [settings.show_frontmatter, t]);

  // ---- External modifications reload the doc unless there are unsaved edits ----

  useEffect(() => {
    let sequence = 0;
    const stop=window.desktop.onVaultUpdated((changedSourceId, changes) => {
      const expectedSourceId = isDiary ? "diary" : libraryId(vaultPath);
      if (changedSourceId !== expectedSourceId || dirtyRef.current || saveInFlight.current || renamingFile.current) return;
      if (changes && !changes.upserted.some(item => norm(item.path) === norm(notePathRef.current))) return;
      const request = ++sequence;
      const before = revision.current;
      const view = ensureEditor();
      if (!view || containerSession(view.state)) return;
      void (async () => {
        try {
          const note = await window.desktop.readNote(documentAddress(notePath));
          const incoming = note.content.replace(/\r\n/g, "\n");
          if (request !== sequence || notePathRef.current!==notePath || revision.current !== before || dirtyRef.current || saveInFlight.current
            || renamingFile.current || viewRef.current !== view || containerSession(view.state)) return;
          crlfRef.current = note.content.includes("\r\n");
          libraryRevisionRef.current=note.libraryRevision;
          diaryRevisionRef.current = note.diaryRevision ?? undefined;
          if (incoming !== view.state.doc.toString()) {
            view.dispatch({
              changes: { from: 0, to: view.state.doc.length, insert: incoming },
              // External reloads are not undoable — Ctrl+Z should step back
              // through the user's own edits, not revert the file watcher
              annotations: [Transaction.remote.of(true), Transaction.addToHistory.of(false)],
              filter: false,
            });
            setDocText(incoming);
          }
        } catch { /* note vanished externally; deletion handled on next save */ }
      })();
    });
    return ()=>{sequence++;stop();};
  }, [vaultPath, notePath, ensureEditor]);

  // ---- Mode switching: restore the viewport to the same region ----

  const switchMode = useCallback((next: EditorMode) => {
    if (next === "read") {
      pendingReadInsert.current = null;
      setPendingEditFor(null);
    }
    if (next === mode || (next === "edit" && preparingEdit)) return;
    if (!pendingReadInsert.current) captureScrollAnchor(mode);
    const view = ensureEditor();
    if (next === "edit" && view && ready && previewScrollRef.current) {
      setPendingEditFor(notePath);
      return;
    }
    if (next === "read") {
      if (view && containerSession(view.state)) commitActiveBlock(view, false);
      setDocText(view?.state.doc.toString() ?? "");
    }
    setMode(next);
  }, [mode, preparingEdit, notePath, ready, captureScrollAnchor, ensureEditor]);

  // App shortcut: only the editor inside the active vault pane reacts (the
  // event carries the vault path).
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<ShortcutEventDetail>).detail;
      if (detail?.action !== "toggleReadEdit" || detail.vaultPath !== vaultPath || !ready) return;
      if (!focused || calloutDraft) return;
      switchMode(mode === "edit" || preparingEdit ? "read" : "edit");
    };
    window.addEventListener(SHORTCUT_EVENT, handler);
    return () => window.removeEventListener(SHORTCUT_EVENT, handler);
  }, [vaultPath, ready, mode, preparingEdit, switchMode, focused, calloutDraft]);

  // Lay out the editor behind the unchanged reading view. A scroll effect
  // only queues a target, so don't reveal it until CM has measured that view.
  useLayoutEffect(() => {
    const view = viewRef.current;
    if (!preparingEdit || !ready || !view) return;
    const anchor = scrollAnchorRef.current;
    let cancelled = false;
    const current = () => !cancelled && viewRef.current === view && notePathRef.current === notePath;
    const scroller = view.scrollDOM;
    let frame = 0;
    const reveal = () => {
      if (!current()) return;
      const pending = pendingReadInsert.current;
      if (pending) {
        pendingReadInsert.current = null;
        // Insert at what the reading view was showing, not at a hidden caret
        // left over from an earlier edit session.
        const rect = scroller.getBoundingClientRect();
        const pos = view.posAtCoords({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 })
          ?? view.viewport.from;
        applyInsert(pending.request, pending.content, pos);
      }
      setPendingEditFor(null);
      setMode("edit");
    };
    const waitForViewport = (parseRetries: number) => {
      view.requestMeasure({
        read: () => undefined,
        write: () => {
          if (!current()) return;
          // The scroll target is applied at the end of the measure loop, after
          // write callbacks. Check the resulting viewport outside that loop.
          frame = requestAnimationFrame(() => {
            if (!current()) return;
            if (!view.inView) {
              waitForViewport(parseRetries);
            } else if (parseRetries > 0 && !syntaxTreeAvailable(view.state, view.viewport.to)) {
              waitForViewport(parseRetries - 1);
            } else {
              reveal();
            }
          });
        },
      });
    };
    view.requestMeasure();
    frame = requestAnimationFrame(() => {
      if (!current()) return;
      // This public geometry getter flushes any pending first measurement.
      view.lineBlockAtHeight(0);
      const target = editScrollTarget(view, anchor);
      if ("pos" in target) {
        view.dispatch({ effects: EditorView.scrollIntoView(target.pos, { y: "center" }) });
      } else {
        scroller.scrollTop = target.scrollTop;
      }
      waitForViewport(2);
    });
    // A hidden split or a viewport that doesn't stabilize must not trap the
    // toggle in the reading state indefinitely.
    const fallback = setTimeout(reveal, 250);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      clearTimeout(fallback);
    };
  }, [preparingEdit, ready, notePath, applyInsert]);

  useLayoutEffect(() => {
    const pending = pendingReadInsert.current;
    if (mode !== "edit" || !pending) return;
    pendingReadInsert.current = null;
    applyInsert(pending.request, pending.content, 0);
  }, [mode, applyInsert]);

  useLayoutEffect(() => {
    if (mode !== "read" || !ready || previewPath !== notePath) return;
    // Reading view: measure and restore synchronously — the preview's DOM is
    // committed here, so this lands before the first paint (no top flash)
    const container = previewScrollRef.current;
    if (!container) return;
    const { section, headingLine, frac, ratio, token } = scrollAnchorRef.current;
    const allHeads = Array.from(container.querySelectorAll<HTMLElement>(PREVIEW_HEADING_SEL));
    // Source and rendered heading lists can differ (Setext headings,
    // frontmatter `#` lines). Map the captured source line onto the rendered
    // headings instead of trusting the ordinal.
    let readSection = section;
    if (headingLine != null) {
      readSection = -1;
      for (let i = 0; i < allHeads.length; i++) {
        const line = Number(allHeads[i].dataset.sourceLine);
        if (Number.isSafeInteger(line) && line <= headingLine) readSection = i;
        else break;
      }
    }
    const el = readSection >= 0 && readSection < allHeads.length ? allHeads[readSection] : null;
    // A heading inside a collapsed fold body has no box and can't be centered
    if (el && el.getClientRects().length > 0) {
      const rect = container.getBoundingClientRect();
      const ctop = container.scrollTop;
      const contentTopOf = (e: HTMLElement) => e.getBoundingClientRect().top - rect.top + ctop;
      const startC = contentTopOf(el);
      const endEl = readSection + 1 < allHeads.length ? allHeads[readSection + 1] : null;
      const endC = endEl ? contentTopOf(endEl) : container.scrollHeight;
      const estimateC = startC + frac * Math.max(0, endC - startC);
      // Prefer the exact text captured at the center
      const tokenTop = token
        ? nearestRenderedTokenTop(container, el, endEl, token, estimateC, rect.top, ctop)
        : null;
      if (tokenTop != null) {
        container.scrollTop = Math.max(0, tokenTop - container.clientHeight / 2);
        return;
      }
      container.scrollTop = Math.max(0, estimateC - container.clientHeight / 2);
      return;
    }
    container.scrollTop = ratio * Math.max(0, container.scrollHeight - container.clientHeight);
  }, [mode, ready, previewPath, notePath]);

  useEffect(() => {
    if (mode !== "edit" || !ready || !focused || insertOpen) return;
    const view = viewRef.current;
    if (!view) return;
    const raf = requestAnimationFrame(() => {
      // Quick task capture can take focus while the diary is still loading.
      if (embedded && document.activeElement?.matches("input, textarea")) return;
      if (viewRef.current === view && !containerSession(view.state)) view.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [mode, ready, focused, insertOpen, embedded]);

  const handleToggleTask = (taskIndex: number) => {
    const view = ensureEditor();
    if (!view) return;
    const updated = toggleTaskInSource(view.state.doc.toString(), taskIndex);
    if (updated) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: updated } });
      setDocText(updated);
    }
  };

  const jumpToEditHeading = (id: string) => {
    const view = viewRef.current;
    if (!view) return;
    const lineNo = Number(id);
    if (!Number.isInteger(lineNo) || lineNo < 1 || lineNo > view.state.doc.lines) return;
    const doc = view.state.doc;
    const { from } = doc.line(lineNo);
    const scroller = view.scrollDOM;
    setEditActiveId(id);
    editOutlineScroll.jump(scroller, () => {
      if (viewRef.current !== view || view.state.doc !== doc) return null;
      // Offscreen blocks are estimates. Re-read the height map as CodeMirror
      // renders the intervening lines, and require real coordinates to land.
      const block = view.lineBlockAt(from);
      const coords = view.viewport.from <= from && from <= view.viewport.to ? view.coordsAtPos(from, 1) : null;
      return { top: headingScrollTop(scroller, coords?.top ?? view.documentTop + block.top), measured: coords !== null };
    }, (measured) => {
      view.dispatch({
        selection: { anchor: from },
        effects: measured ? undefined : EditorView.scrollIntoView(from, { y: "center" }),
      });
      view.focus();
      // Showing the source markers at the new caret can rewrap the heading.
      if (measured) {
        const coords = view.coordsAtPos(from, 1);
        if (coords) scroller.scrollTop = headingScrollTop(scroller, coords.top);
      }
    });
  };

  // Keep the outline highlight in sync with the line crossing the edit
  // viewport's vertical center. Keyed off editOutline so heading-line shifts
  // after edits recompute it.
  useLayoutEffect(() => {
    if (mode !== "edit" || !ready) return;
    const view = viewRef.current;
    if (!view) return;
    const heads = editOutline.map((item) => Number(item.id));
    const scroller = view.scrollDOM;
    const tracking = editOutlineScroll.track(scroller, view.dom, () => {
      // The outline only needs the measured line. A coordinate-to-caret lookup
      // forces pending measurements and scroll-anchor corrections mid-drag.
      const center = viewportCenter(scroller) - view.documentTop;
      const lines = view.viewportLineBlocks;
      const line = lines.find(({ top, bottom }) => top <= center && center < bottom)
        ?? (view.viewport.from === 0 && center < 0 ? lines[0] : undefined)
        ?? (view.viewport.to === view.state.doc.length ? lines[lines.length - 1] : undefined);
      if (!line) return;
      const centerLine = view.state.doc.lineAt(line.from).number;
      // At the top before the first heading, the first section counts as current
      let next: string | null = heads.length > 0 ? String(heads[0]) : null;
      for (let i = 0; i < heads.length && heads[i] <= centerLine; i++) next = String(heads[i]);
      setEditActiveId(next);
    });
    const resize = new ResizeObserver(tracking.schedule);
    resize.observe(scroller);
    return () => {
      resize.disconnect();
      tracking.dispose();
    };
  }, [mode, ready, notePath, editOutline, editOutlineScroll]);

  useLayoutEffect(() => {
    if (!onBottomSpaceChange || !ready || (mode === "read" && previewPath !== notePath)) return;
    const view = viewRef.current;
    const scroller = mode === "edit" ? view?.scrollDOM : previewScrollRef.current;
    const body = mode === "edit" ? view?.contentDOM : scroller?.firstElementChild;
    if (!scroller || !(body instanceof HTMLElement)) return;
    // Measure at the top of the document so scrolling cannot reveal artwork
    // behind the last paragraph. Observe rewraps and late-loading images too.
    const measure = () => {
      const padding = parseFloat(getComputedStyle(body).paddingBottom);
      const height = scroller.clientHeight;
      onBottomSpaceChange(height ? Math.max(0, height - body.offsetHeight + padding) : 0);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    observer.observe(body);
    measure();
    return () => observer.disconnect();
  }, [mode, ready, notePath, previewPath, onBottomSpaceChange]);

  const restored = useRef(false);
  useLayoutEffect(() => {
    const view = viewRef.current;
    if (!ready || !tabSession || parked || (mode === "read" && previewPath !== notePath)) return;
    const scroller = mode === "edit" ? view?.scrollDOM : previewScrollRef.current;
    if (!scroller) return;
    if (!restored.current && session.scrollTop != null && session.mode === mode) {
      scroller.scrollTop = session.scrollTop;
      if (mode === "edit") view?.requestMeasure();
    }
    restored.current = true;
    return () => {
      const selection = (view ?? viewRef.current)?.state.selection.main;
      if (selection) Object.assign(session, { anchor: selection.anchor, head: selection.head });
      Object.assign(session, { mode, scrollTop: scroller.scrollTop });
    };
  }, [mode, ready, session, tabSession, parked, previewPath, notePath]);

  // ---- Inline rename from the toolbar title ----

  const [renaming, setRenaming] = useState(false);

  const renameNote = async (nextTitle: string) => {
    if (nextTitle === title) return true;
    const view = ensureEditor();
    if (!view || !onNoteRenamed) return false;
    renamingFile.current = true;
    try {
      let result: Awaited<ReturnType<typeof window.desktop.renameNote>>;
      try {
        if (containerSession(view.state)) {
          commitActiveBlock(view, false, true);
          if (containerSession(view.state)) {
            showToast(t["common.saveFailed"], "error");
            return false;
          }
        }
        do {
          if (!await saveNowRef.current() || viewRef.current !== view) return false;
        } while (dirtyRef.current);
        result = await window.desktop.renameNote(documentAddress(notePath), nextTitle);
      } catch {
        showToast(t["vault.renameFailed"], "error");
        return false;
      }
      // The file has already moved on disk; follow-up UI work must never be
      // reported as a failed rename.
      onNoteRenamed(result.path, result.title);
      window.dispatchEvent(new Event("project-links:changed"));
      showToast(t["vault.renamed"].replace("{name}", result.title));
      return true;
    } finally {
      renamingFile.current = false;
    }
  };

  const openInsert = useCallback(() => {
    if (insertMenuRequest.current) { closeInsertMenu(); return; }
    if (!ready) return;
    const outer = ensureEditor();
    if (!outer) return;
    const owner = document.activeElement?.closest<HTMLElement>(".cm-editor");
    const view = owner && outer.dom.contains(owner) ? EditorView.findFromDOM(owner) ?? outer : outer;
    const request = captureInsertRequest(outer, view, { fromReading: mode === "read" });
    if (!request) return;
    if (mode === "read") captureScrollAnchor("read");
    insertMenuRequest.current = request;
    setInsertMenuOpen(true);
  }, [captureInsertRequest, captureScrollAnchor, closeInsertMenu, mode, ready, ensureEditor]);

  const confirmInsert = useCallback((request: InsertRequest, content: InsertContent) => {
    if (insertRequestRef.current !== request || viewRef.current !== request.outer) return;
    if (request.fromReading) {
      pendingReadInsert.current = { request, content };
      switchMode("edit");
    } else {
      applyInsert(request, content, request.pos);
    }
  }, [applyInsert, switchMode]);

  const openInsertKind = useCallback((request: InsertRequest, kind?: InsertKind) => {
    if (kind === "callout" && request.view !== request.outer) {
      releaseInsertRequest(request);
      return;
    }
    insertRequestRef.current = request;
    if (kind === "math") {
      confirmInsert(request, { kind });
      closeInsertDialog(request);
      return;
    }
    if (kind === "image") {
      setInsertDialog(null);
      void (async () => {
        try {
          const ref = await window.desktop.pickAttachment(vaultPath);
          if (!ref || insertRequestRef.current !== request) return;
          const target = await imagePathFor(ref, vaultPath, notePath);
          const spec = serializeEmbedSpec({ kind: "image", target, size: null });
          confirmInsert(request, { kind: "embed", syntax: `![[${spec}]]` });
        } catch {
          if (insertRequestRef.current === request) showToast(t["insert.pickImageFailed"], "error");
        } finally {
          closeInsertDialog(request);
        }
      })();
      return;
    }
    setInsertDialog({ request, kind });
  }, [closeInsertDialog, confirmInsert, notePath, releaseInsertRequest, showToast, t, vaultPath]);

  const showInsertDialog = useCallback((outer: EditorView, view: EditorView, options?: InsertOptions) => {
    const request = captureInsertRequest(outer, view, options);
    if (request) openInsertKind(request, options?.kind);
  }, [captureInsertRequest, openInsertKind]);

  const chooseToolbarInsert = (kind: InsertKind) => {
    const request = insertMenuRequest.current;
    if (!request || insertRequestRef.current || viewRef.current !== request.outer) {
      closeInsertMenu();
      return;
    }
    insertMenuRequest.current = null;
    setInsertMenuOpen(false);
    openInsertKind(request, kind);
  };

  const handleEditorContextMenu = useCallback((e: React.MouseEvent) => {
    const outer = viewRef.current;
    if (!outer) return;
    const target = e.target as HTMLElement | null;
    const editorEl = target?.closest<HTMLElement>(".cm-editor");
    const view = (editorEl && EditorView.findFromDOM(editorEl)) || outer;
    const menuDoc = view.state.doc;

    const widgetEl = target?.closest?.<HTMLElement>("[data-block-from], .cm-md-embed-inline") ?? null;
    let pos = view.posAtCoords({ x: e.clientX, y: e.clientY }, false) ?? view.state.selection.main.head;
    if (widgetEl && view.contentDOM.contains(widgetEl)) {
      try {
        pos = view.posAtDOM(widgetEl, 0);
      } catch {
        /* keep the position underneath the cursor */
      }
    }
    if (widgetEl?.classList.contains("cm-md-embed-inline")) {
      const embed = inlineEmbedAt(view.state, pos);
      if (embed) {
        const items = inlineEmbedMenu(view, embed, t, showToast);
        onContextMenu(e, guardBlockMenu(view, items), { preserveFocus: true });
        return;
      }
    }
    const block = blockAt(view.state, pos);
    const field = target?.closest<HTMLTextAreaElement>("textarea[data-subeditor]") ?? null;
    const clipboardError = () => showToast(t["menu.clipboardFailed"], "error");

    if (block) {
      const clipboard = field ? editorContextActions(view, pos, field, t, clipboardError) : [];
      const menu = blockMenuItems(view, block, target, t, showToast, clipboard);
      onContextMenu(e, menu.items, { onClose: menu.onClose, preserveFocus: true });
      return;
    }

    const selection = view.state.selection.main;
    const insert: MenuItem = {
      label: t["insert.title"], icon: <Plus size={14} />,
      children: insertMenuItems(t, (kind) => {
        if (view.state.doc !== menuDoc) return;
        const anchor = selection.from <= pos && pos <= selection.to ? insertSelectionEnd(view) : pos;
        showInsertDialog(outer, view, { pos: anchor, kind });
      }, view === outer),
    };
    const items = editorContextActions(view, pos, field, t, clipboardError, insert);
    onContextMenu(e, items, { preserveFocus: true });
  }, [onContextMenu, showInsertDialog, showToast, t]);

  const blockToolbar = useBlockToolbar(mountRef, ready && mode === "edit" && focused && !calloutDraft);

  const closeCallout = () => {
    const view = calloutDraft?.view;
    setCalloutDraft(null);
    if (view && viewRef.current === view) view.focus();
  };

  const canToggleWithShortcut = !embedded && ready && !calloutDraft;
  const toolbar = useMemo<ToolbarContribution>(() => {
    // Today's embedded editor has no active vault shortcut target.
    const toggleHint = canToggleWithShortcut
      ? shortcutTitle(t["settings.shortcutToggleReadEdit"], settings.shortcuts.toggleReadEdit)
      : undefined;
    const insertButton = (
      <span ref={insertMenuAnchor} className="inline-flex">
        <Button variant="ghost" size="icon-sm" onMouseDown={(event) => event.preventDefault()}
          onClick={openInsert} title={t["insert.title"]} aria-label={t["insert.title"]}
          aria-haspopup="menu" aria-expanded={insertMenuOpen}>
          <Plus size={16} />
        </Button>
      </span>
    );
    const titleNode = embedded ? undefined : (
      <>
        {toolbarTitle}
        {ready && (onRenameDiary || onNoteRenamed) && (
          <RenameButton onClick={onRenameDiary ?? (() => setRenaming(true))} />
        )}
      </>
    );
    return {
      title: titleNode,
      subtitle: <SaveStatus progress={saveProgress} dirty={dirty} />,
      controls: diaryNeighbors && (
        <ToolbarGroup>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={!diaryNeighbors.previous.date}
            onClick={diaryNeighbors.previous.onOpen}
            title={`${t["growth.diary.previous"]}${diaryNeighbors.previous.date ? `\n${diaryNeighbors.previous.date}` : ""}`}
            aria-label={`${t["growth.diary.previous"]}${diaryNeighbors.previous.date ? ` · ${diaryNeighbors.previous.date}` : ""}`}
          >
            <ChevronLeft size={16} />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={!diaryNeighbors.next.date}
            onClick={diaryNeighbors.next.onOpen}
            title={`${t["growth.diary.next"]}${diaryNeighbors.next.date ? `\n${diaryNeighbors.next.date}` : ""}`}
            aria-label={`${t["growth.diary.next"]}${diaryNeighbors.next.date ? ` · ${diaryNeighbors.next.date}` : ""}`}
          >
            <ChevronRight size={16} />
          </Button>
        </ToolbarGroup>
      ),
      actions: (
        <>
          {blockToolbar.docked}
          {insertButton}
          {publicNote && ready && <ToolbarFileActions location={{ kind: "note", root: vaultPath, path: notePath }} />}
          {!embedded && (
            <ToolbarSplitButton active={!!splitOpen} onClick={() => onToggleSplit?.()} />
          )}
        </>
      ),
      trailing: (
        <SegmentedToggle
          value={mode}
          onChange={switchMode}
          options={[
            { value: "edit", label: t["editor.edit"], icon: Pencil, title: toggleHint },
            { value: "read", label: t["editor.reading"], icon: BookOpen, title: toggleHint },
          ]}
        />
      ),
    };
  }, [
    publicNote, vaultPath, toolbarTitle, diaryNeighbors, dirty, embedded, mode, canToggleWithShortcut, settings.shortcuts.toggleReadEdit,
    notePath, onNoteRenamed, onRenameDiary, onToggleSplit, openInsert,
    ready, saveProgress, splitOpen, switchMode, t, title, blockToolbar.docked, insertMenuOpen,
  ]);

  useToolbarContribution(toolbarScope, toolbar);

  if (loadFailed) {
    return (
      <EmptyState
        size="module" fill
        icon={<DataIssueIndicator reason={loadFailed} size={28} />}
        actions={<>
          <Button size="sm" onClick={() => setReadAttempt(n => n + 1)}>{t["maintenance.recheck"]}</Button>
          <Button variant="soft" size="sm" onClick={() => onNoteGone(notePath)}>
            {embedded ? t["common.close"] : t["editor.closeTab"]}
          </Button>
        </>}
      />
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {objects.quick && <InsertModal {...objects.quick} />}
      <div ref={referenceRoot} className={`flex-1 min-h-0 relative ${embedded ? "" : `${desk.materials} ${styles.mat}`}`}>
        {!embedded && (
          <div aria-hidden data-diary={isDiary || undefined} className={`${desk.stock} ${styles.page}`} />
        )}
        {!ready ? (
          <TideLoader className="absolute inset-0" label={isDiary ? t["loading.diary"] : t["loading.note"]} />
        ) : null}
        <div
          ref={mountRef}
          className={!ready || (mode === "read" && !preparingEdit)
            ? "hidden"
            : `absolute inset-0${preparingEdit ? " opacity-0 pointer-events-none" : ""}`}
          inert={preparingEdit}
          onContextMenu={handleEditorContextMenu}
          onMouseDownCapture={handleEditorMouseDownCapture}
        />
        {mode === "edit" && ready && (
          <OutlineCard items={editOutline} onJump={jumpToEditHeading} activeId={editActiveId} />
        )}
        {blockToolbar.floating}
        {blockToolbar.dialog}
        {mode === "read" && ready && (
          <Suspense fallback={<TideLoader className="h-full" label={isDiary ? t["loading.diary"] : t["loading.note"]} />}>
            <MarkdownPreview
              onMounted={previewMounted}
              content={docText}
              assetContext={assetContext}
              foldScope={notePath}
              scrollRef={previewScrollRef}
              initialSection={scrollAnchorRef.current.section}
              preparingEdit={preparingEdit}
              onToggleTask={handleToggleTask}
              onResolveRelativeLink={(href) => onOpenNoteLink(resolveRelativeLink(href, notePath))}
              onOpenLink={openLink}
              onOpenImage={openViewer}
            />
          </Suspense>
        )}
      </div>
      {objects.enabled && <ObjectReferences root={referenceRoot} editor={viewRef} />}
      <DropdownMenu open={insertMenuOpen} onClose={closeInsertMenu} anchorRef={insertMenuAnchor} align="right" keyboard>
        {insertMenuItems(t, chooseToolbarInsert, true).map((item) => (
          <DropdownMenuItem key={item.label} onClick={() => item.onClick?.()}>{item.icon}{item.label}</DropdownMenuItem>
        ))}
      </DropdownMenu>
      {calloutDraft && calloutDraft.view === viewRef.current && (
        <CalloutEditorModal allowObjects={objects.enabled}
          title={calloutDraft.block.title}
          type={calloutDraft.block.rawType}
          body={calloutDraft.body}
          extensions={calloutDraft.extensions}
          onContextMenu={handleEditorContextMenu}
          onInsert={(view) => showInsertDialog(calloutDraft.view, view)}
          onFinish={(type, nextTitle, body, save) => {
            const { view, doc, block } = calloutDraft;
            if (view !== viewRef.current || view.state.doc !== doc) {
              showToast(t["blockCallout.sourceChanged"], "error");
              return false;
            }
            if (!writeCallout(view, block, type, nextTitle, body)) return false;
            if (save) void saveNowRef.current();
            return true;
          }}
          onClose={closeCallout}
        />
      )}
      {insertDialog && (
        <InsertModal
          vaultPath={vaultPath}
          allowCallout={insertDialog.request.view === insertDialog.request.outer}
          allowObjects={objects.enabled}
          initialKind={insertDialog.kind}
          initialDisplay="preview"
          onInsert={(content) => confirmInsert(insertDialog.request, content)}
          onChooseImmediate={(kind) => openInsertKind(insertDialog.request, kind)}
          onClose={() => closeInsertDialog(insertDialog.request)}
        />
      )}
      {onNoteRenamed && (
        <RenameModal
          open={renaming}
          icon={Pencil}
          initialValue={title}
          description={t["menu.renameFileHint"]}
          onClose={() => setRenaming(false)}
          onSubmit={renameNote}
        />
      )}
      <ImageViewer
        open={viewer !== null}
        images={viewer?.images ?? []}
        index={viewer?.index ?? 0}
        onIndexChange={(index) =>
          setViewer((current) => (current ? { ...current, index } : current))
        }
        onClose={() => setViewer(null)}
      />
    </div>
  );
}
