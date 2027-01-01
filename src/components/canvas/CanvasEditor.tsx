import { documentAddress } from "../../lib/api";
import DataIssueIndicator from "../DataIssueIndicator";
import { readIssue } from "../../lib/dataIssues";
import type { DataIssueReason } from "../../shared/models";
import { menuSeparator } from "../../lib/menuGroups";
import { shortcutTitle } from "../../lib/useShortcuts";
import { Hand, MousePointer2, StickyNote, Bookmark, ImagePlus, AtSign } from "lucide-react";
import { normalizePath } from "../../lib/paths";
import { MediaObjectViewer, type ViewerSequence } from "../GalleryViewer";
import { imageExtension, isImageInput, vaultFileUrl } from "../../lib/assetUrl";
import { isBoardImage, newCanvasId, type TextNode } from "../../lib/canvas/model";
import type { ElementSize } from "../useElementSize";
import { useObjectActions } from "../../lib/useObjectActions";
import { parseObjectUri } from "../../lib/objectLinks";
import type { CanvasParser } from "../../lib/canvas/parseCache";
import { startLoad } from "../../lib/loadTiming";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceBetween,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceBetween,
  ArrowLeftFromLine,
  ArrowRightToLine,
  ArrowRightLeft,
  ExternalLink,
  Route,
  TextCursorInput,
  BookmarkPlus,
  BoxSelect,
  Clipboard,
  Copy,
  CopyPlus,
  Scissors,
  Frame,
  Maximize2,
  PanelRight,
  Pencil,
  Plus,
  Spline,
  Trash2,
  TriangleAlert,
  Weight,
} from "lucide-react";
import type { Connection } from "@xyflow/react";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { useSettings } from "../../lib/settings";
import { createSessionSlot, useTabGuard } from "../../lib/workspace/sessions";
import { useAutosaveTimer } from "../../lib/useAutosave";
import { MAX_CANVAS_PRESETS, type CanvasPreset } from "../../shared/settings";
import { presetFromNode } from "../../lib/canvas/presets";
import { notifyCanvasSaved } from "../../lib/canvas/events";
import { renameCanvasFile } from "../../lib/canvas/rename";
import PresetBar from "./PresetBar";
import RenameModal, { RenameButton } from "../RenameModal";
import ConfirmDialog from "../ConfirmDialog";
import { useContextMenu } from "../../lib/useContextMenu";
import { useToolbarContribution, type ToolbarContribution, type ToolbarHeading } from "../toolbar/ToolbarProvider";
import { buildColorMenuItem } from "../ColorPicker";
import type { MenuItem } from "../ContextMenu";
import Button from "../Button";
import { ToolbarFileActions, ToolbarGroup, ToolbarSplitButton } from "../ToolbarControls";
import EmptyState from "../EmptyState";
import desk from "../Desk.module.css";
import styles from "./CanvasSurface.module.css";
import Modal from "../Modal";
import { PendingContent } from "../TideLoader";
import SaveStatus, { type SaveProgress } from "../SaveStatus";
import {
  DEFAULT_EDGE_LABEL_POSITION,
  MAX_EDGE_BENDS,
  normalizeEdgeStyle,
  DEFAULT_GROUP_HEIGHT,
  DEFAULT_GROUP_WIDTH,
  EDGE_PATHS,
  EDGE_ENDS,
  EDGE_WIDTHS,
  LINE_STYLES,
  MIN_NODE_HEIGHT,
  MIN_NODE_WIDTH,
  NODE_HEIGHT,
  NODE_WIDTH,
  clampGroupHeight,
  clampGroupWidth,
  createGroup,
  createNode,
  newEdgeId,
  sanitizeLabelPosition,
  serializeCanvas,
  type CanvasDoc,
  type CanvasGroup,
  type CanvasNode,
  type CanvasTarget,
  type CanvasViewport,
} from "../../lib/canvas/model";
import {
  addEdge,
  addGroup,
  addNode,
  copySelection,
  insertFragment,
  type CanvasFragment,
  findEdge,
  findGroup,
  findNode,
  hasConnection,
  removeEdges,
  removeGroups,
  removeNodes,
  updateEdge,
  updateGroup,
  updateGroups,
  updateNodes,
  type CanvasEdgePatch,
  type CanvasGroupPatch,
  type CanvasNodePatch,
  type NodeMove,
} from "../../lib/canvas/graph";
import { readClipboard } from "../../lib/readClipboard";
import { readCanvasFragment, writeCanvasClipboard } from "../../lib/canvas/clipboard";
import { cardSize, updateSizedNode } from "../../lib/canvas/cardSize";
import {
  emptyHistory,
  recordHistory,
  redoHistory,
  undoHistory,
  type CanvasHistory,
} from "../../lib/canvas/history";
import {
  alignNodes,
  distributeNodes,
  type AlignMode,
  type DistributeMode,
} from "../../lib/canvas/geometry";
import BoardFlow, { type BoardInsertPosition, type FocusRequest } from "./BoardFlow";
import type { NodeBounds } from "./nodes/BoardNode";
import NodeDetailPanel from "./NodeDetailPanel";
import EdgeDetailPanel, { EDGE_WIDTH_LABEL_KEYS, LINE_STYLE_KEYS } from "./EdgeDetailPanel";
import FrameDetailPanel from "./FrameDetailPanel";
import SelectionToolbar from "./SelectionToolbar";
import { ObjectPickerModal } from "../ObjectPicker";

type Status = "loading" | "ready" | "missing" | "error";

interface Props {
  parse: CanvasParser;
  vaultPath: string;
  canvasPath: string;
  title: string;
  focused: boolean;
  toolbarScope: string;
  splitOpen: boolean;
  onToggleSplit: () => void;
  toolbarTitle: ToolbarHeading;
  onClose: () => void;
  onRenamed: (path: string, title: string) => void;
}

function sameSet(previous: Set<string>, next: string[]): boolean {
  if (previous.size !== next.length) return false;
  return next.every((id) => previous.has(id));
}

const useCanvasSession = createSessionSlot(() => ({
  nodes: new Set<string>(), edges: new Set<string>(), detailOpen: false,
}));

export default function CanvasEditor({
  parse,
  vaultPath,
  canvasPath,
  title,
  focused,
  toolbarScope,
  splitOpen,
  onToggleSplit,
  toolbarTitle,
  onClose,
  onRenamed,
}: Props) {
  const { t } = useT();
  const showToast = useToast();
  const { values, set: setSetting } = useSettings();
  const { onContextMenu: openContextMenu } = useContextMenu();

  const session = useCanvasSession();
  const [failure, setFailure] = useState<DataIssueReason>("unreadable");
  const [status, setStatus] = useState<Status>("loading");
  const [gridPreview, setGridPreview] = useState<number | null>(null);
  const [doc, setDoc] = useState<CanvasDoc | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saveProgress, setSaveProgress] = useState<SaveProgress>(null);
  const conflictRef = useRef(false);
  const [conflict, setConflict] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [selectedEdgeIds, setSelectedEdgeIds] = useState<Set<string>>(() => new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [preview, setPreview] = useState<CanvasNode | null>(null);
  const previewText = useCallback((node: CanvasNode, text: string) => {
    setPreview(node.kind === "text"
      ? { ...node, text, ...cardSize(node, text) }
      : { ...node, caption: text });
  }, []);
  const [notesRequest, setNotesRequest] = useState<string | null>(null);
  const notesRef = useRef<HTMLTextAreaElement>(null);
  const [detailOpen, setDetailOpen] = useState(session.detailOpen);
  useEffect(() => {
    if (status === "ready") Object.assign(session, { nodes: selectedIds, edges: selectedEdgeIds, detailOpen });
  }, [status, selectedIds, selectedEdgeIds, detailOpen, session]);
  const [picker, setPicker] = useState<BoardInsertPosition>();
  const [image, setImage] = useState<ViewerSequence>();
  const activePath = useRef(canvasPath);
  useEffect(() => {
    activePath.current = canvasPath;
    setPicker(undefined);
    setImage(undefined);
    return () => { activePath.current = ""; };
  }, [canvasPath]);
  const [presetForSave, setPresetForSave] = useState<TextNode | null>(null);
  const [presetForRename, setPresetForRename] = useState<CanvasPreset | null>(null);
  const [presetForDelete, setPresetForDelete] = useState<CanvasPreset | null>(null);
  const [tool, setTool] = useState<"select" | "pan" | "text" | "frame">("select");
  const [presetsOpen, setPresetsOpen] = useState(false);
  const toolsRef = useRef<HTMLDivElement>(null);
  const chooseTool = (next: typeof tool) => {
    setPresetsOpen(false);
    setTool(next);
    rootRef.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (!presetsOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (!toolsRef.current?.contains(event.target as Node)) setPresetsOpen(false);
    };
    document.addEventListener("pointerdown", dismiss, true);
    return () => document.removeEventListener("pointerdown", dismiss, true);
  }, [presetsOpen]);
  const [groupForRename, setGroupForRename] = useState<CanvasGroup | null>(null);
  const [fitSignal, setFitSignal] = useState(0);
  const [insertSignal, setInsertSignal] = useState(0);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const [viewKey, setViewKey] = useState(0);

  const rootRef = useRef<HTMLDivElement>(null);
  const docRef = useRef<CanvasDoc | null>(null);
  const dirtyRef = useRef(false);
  const { schedule: scheduleAutosave, cancel: cancelAutosave } = useAutosaveTimer();
  const statusRef = useRef<Status>("loading");
  const historyRef = useRef<CanvasHistory>(emptyHistory());
  const modifiedAtRef = useRef<number | null>(null);
  const revisionRef = useRef(0);
  const saveInFlight = useRef<Promise<boolean> | null>(null);
  const pendingSaveRef = useRef(false);
  const mountedRef = useRef(false);
  const focusNonceRef = useRef(0);
  const insertCountRef = useRef(0);
  const titleRef = useRef(title);
  titleRef.current = title;
  statusRef.current = status;

  const markDirty = useCallback((value: boolean) => {
    dirtyRef.current = value;
    setDirty(value);
  }, []);

  const readStampRef=useRef<string|undefined>(undefined);
  const readGeneration=useRef(0);
  const load = useCallback(async () => {
    const generation=++readGeneration.current;
    setStatus("loading");
    conflictRef.current = false;
    setConflict(false);
    try {
      const finish = startLoad("canvas.readAndParse");
      const content = await window.desktop.readCanvas(documentAddress(canvasPath));
      if(!mountedRef.current || generation!==readGeneration.current)return;
      const parsed = parse(content);
      if(content.readStamp)void window.desktop.catalogFeedback(canvasPath,content.readStamp,
        parsed.corrupt?(parsed.unsupported?"unsupported":"invalid"):null).catch(()=>{});
      finish();
      readStampRef.current=content.readStamp;
      modifiedAtRef.current = content.modifiedAt;
      historyRef.current = emptyHistory();
      docRef.current = parsed.doc;
      setDoc(parsed.doc);
      if (parsed.corrupt) setFailure(parsed.unsupported ? "unsupported" : "invalid");
      setStatus(parsed.corrupt ? "error" : "ready");
      markDirty(false);
      setSaveProgress(null);
      setEditingId(null);
      setSelectedIds(new Set([...session.nodes].filter((id) => findNode(parsed.doc, id) || findGroup(parsed.doc, id))));
      setSelectedEdgeIds(new Set(parsed.doc.edges.filter((edge) => session.edges.has(edge.id)).map((edge) => edge.id)));
      setViewKey((key) => key + 1);
    } catch (error) {
      if(!mountedRef.current || generation!==readGeneration.current)return;
      const reason = readIssue(error);
      setFailure(reason);
      setStatus(reason === "missing" ? "missing" : "error");
    }
  }, [canvasPath, markDirty, parse]);

  useEffect(() => {
    mountedRef.current = true;
    void load();
    return () => { mountedRef.current = false; };
  }, [load]);

  const applyDoc = useCallback((next: CanvasDoc, record = true) => {
    const prev = docRef.current;
    if (!prev || next === prev) return;
    if (record) historyRef.current = recordHistory(historyRef.current, prev);
    revisionRef.current += 1;
    docRef.current = next;
    setDoc(next);
    markDirty(true);
  }, [markDirty]);

  const handleViewportChange = useCallback((viewport: CanvasViewport) => {
    const prev = docRef.current;
    if (!prev) return;
    const old = prev.viewport;
    if (old.x === viewport.x && old.y === viewport.y && old.zoom === viewport.zoom) return;
    const next = { ...prev, viewport };
    revisionRef.current += 1;
    docRef.current = next;
    setDoc(next);
    markDirty(true);
  }, [markDirty]);

  const doSave = useCallback((force: boolean): Promise<boolean> => {
    const current = docRef.current;
    if (!current || statusRef.current !== "ready") return Promise.resolve(false);
    if (saveInFlight.current) {
      pendingSaveRef.current = true;
      return saveInFlight.current;
    }
    conflictRef.current = false;
    const revision = revisionRef.current;
    setSaveProgress("saving");
    const generation=readGeneration.current;
    const stillActive=()=>mountedRef.current && generation===readGeneration.current && activePath.current===canvasPath;
    const pending = window.desktop.saveCanvas(documentAddress(canvasPath), serializeCanvas(current), force ? null : modifiedAtRef.current,readStampRef.current)
      .then((result) => {
        if(!stillActive())return false;
        if ("conflict" in result) {
          setSaveProgress("failed");
          conflictRef.current = true;
          setConflict(true);
          return false;
        }
        readStampRef.current=result.readStamp;
        modifiedAtRef.current = result.modifiedAt;
        notifyCanvasSaved(vaultPath, canvasPath, result.modifiedAt);
        if (revisionRef.current === revision) markDirty(false);
        setSaveProgress(new Date());
        return true;
      })
      .catch((error: unknown) => {
        if(!stillActive())return false;
        setSaveProgress("failed");
        if (/ENOENT|no such file|CANVAS_MISSING/i.test(String(error))) {
          setStatus("missing");
          showToast(t["canvas.missing"], "error");
        } else {
          showToast(t["canvas.saveFailed"], "error");
        }
        return false;
      })
      .finally(() => {
        saveInFlight.current = null;
        const retry = pendingSaveRef.current && dirtyRef.current && stillActive() && !conflictRef.current;
        pendingSaveRef.current = false;
        if (retry) void doSave(false);
      });
    saveInFlight.current = pending;
    return pending;
  }, [canvasPath, markDirty, showToast, t, vaultPath]);

  useEffect(() => {
    if (status !== "ready" || !doc || !dirty) return;
    scheduleAutosave(() => { void doSave(false); }, values.autosave_delay);
    return cancelAutosave;
  }, [cancelAutosave, doc, dirty, doSave, scheduleAutosave, status, values.autosave_delay]);

  const flushCanvas = async () => {
    cancelAutosave();
    while (saveInFlight.current || dirtyRef.current) {
      const saved = await (saveInFlight.current ?? doSave(false));
      if (!saved || !mountedRef.current) return false;
    }
    return true;
  };
  useTabGuard(dirty || saveProgress === "saving", {
    revision: () => revisionRef.current,
    pending: () => dirtyRef.current || !!saveInFlight.current,
    prepare: async () => {
      if (await flushCanvas()) return true;
      return conflictRef.current ? false : "discard";
    },
  });

  const renameCanvas = async (name: string) => {
    if (name === title) return true;
    let next: Awaited<ReturnType<typeof renameCanvasFile>>;
    try {
      if (!await flushCanvas()) return false;
      next = await renameCanvasFile(vaultPath, canvasPath, name);
    } catch {
      showToast(t["canvas.renameFailed"], "error");
      return false;
    }
    // The file has already moved on disk; follow-up UI work must never be
    // reported as a failed rename.
    onRenamed(next.path, next.title);
    showToast(t["vault.renamed"].replace("{name}", next.title));
    return true;
  };

  const requestFocus = useCallback((target: CanvasDoc, id: string) => {
    const node = findNode(target, id);
    if (!node) return;
    focusNonceRef.current += 1;
    setFocusRequest({
      id,
      x: node.x,
      y: node.y,
      width: node.width,
      height: node.height,
      nonce: focusNonceRef.current,
    });
  }, []);

  const handleSelectionChange = useCallback((nodeIds: string[], edgeIds: string[]) => {
    setSelectedIds((previous) => (sameSet(previous, nodeIds) ? previous : new Set(nodeIds)));
    setSelectedEdgeIds((previous) => (sameSet(previous, edgeIds) ? previous : new Set(edgeIds)));
    // Left-click focus: a single selected card, frame, or connection reveals its panel.
    if (nodeIds.length + edgeIds.length === 1) {
      const current = docRef.current;
      const isCard = nodeIds.length === 1 && current !== null && findNode(current, nodeIds[0]) !== undefined;
      const isFrame = nodeIds.length === 1 && current !== null && findGroup(current, nodeIds[0]) !== undefined;
      if (edgeIds.length === 1 || isCard || isFrame) setDetailOpen(true);
    }
  }, []);

  const insertAt = useCallback((position: BoardInsertPosition) => {
    const current = docRef.current;
    if (!current) return;
    setTool("select");
    const cascade = tool === "text" ? 0 : (insertCountRef.current % 5) * 24;
    insertCountRef.current += 1;
    const node = createNode({
      x: Math.round(position.x - MIN_NODE_WIDTH / 2 + cascade),
      y: Math.round(position.y - MIN_NODE_HEIGHT / 2 + cascade),
    });
    const next = addNode(current, node);
    applyDoc(next);
    setSelectedIds(new Set([node.id]));
    setSelectedEdgeIds(new Set());
    setEditingId(node.id);
    setDetailOpen(true);
    requestFocus(next, node.id);
  }, [applyDoc, requestFocus, tool]);

  const insertPreset = useCallback((preset: CanvasPreset, position: BoardInsertPosition) => {
    const current = docRef.current;
    if (!current) return;
    const node = createNode({
      x: Math.round(position.x - preset.width / 2),
      y: Math.round(position.y - preset.height / 2),
      color: preset.color,
      fontSize: preset.fontSize,
      bold: preset.bold,
      align: preset.align,
      valign: preset.valign,
      width: preset.width,
      height: preset.height,
    });
    applyDoc(addNode(current, node));
    setSelectedIds(new Set([node.id]));
    setSelectedEdgeIds(new Set());
    setEditingId(node.id);
    setDetailOpen(true);
  }, [applyDoc]);

  const insertGroup = useCallback((bounds: NodeBounds) => {
    const current = docRef.current;
    if (!current) return;
    const group = createGroup({
      x: Math.round(bounds.x),
      y: Math.round(bounds.y),
      width: clampGroupWidth(Math.round(bounds.width)),
      height: clampGroupHeight(Math.round(bounds.height)),
    });
    applyDoc(addGroup(current, group));
    setSelectedIds(new Set([group.id]));
    setSelectedEdgeIds(new Set());
    setEditingId(null);
    setTool("select");
  }, [applyDoc]);

  const insertGroupAt = useCallback((position: BoardInsertPosition) => {
    insertGroup({
      x: Math.round(position.x - DEFAULT_GROUP_WIDTH / 2),
      y: Math.round(position.y - DEFAULT_GROUP_HEIGHT / 2),
      width: DEFAULT_GROUP_WIDTH,
      height: DEFAULT_GROUP_HEIGHT,
    });
  }, [insertGroup]);

  const frameSelection = useCallback(() => {
    const current = docRef.current;
    if (!current) return;
    const cards = current.nodes.filter((node) => selectedIds.has(node.id));
    if (cards.length < 2) return;
    const padding = 40;
    const minX = Math.min(...cards.map((node) => node.x));
    const minY = Math.min(...cards.map((node) => node.y));
    const maxX = Math.max(...cards.map((node) => node.x + node.width));
    const maxY = Math.max(...cards.map((node) => node.y + node.height));
    const frame = createGroup({
      x: Math.round(minX - padding),
      y: Math.round(minY - padding),
      width: clampGroupWidth(maxX - minX + padding * 2),
      height: clampGroupHeight(maxY - minY + padding * 2),
    });
    applyDoc(addGroup(current, frame));
    setSelectedIds(new Set([frame.id]));
    setSelectedEdgeIds(new Set());
    setDetailOpen(true);
  }, [applyDoc, selectedIds]);

  const openGroupRename = useCallback((id: string) => {
    const current = docRef.current;
    if (!current) return;
    const group = findGroup(current, id);
    if (group) setGroupForRename({ ...group });
  }, []);

  const renameGroup = useCallback((group: CanvasGroup, name: string) => {
    const current = docRef.current;
    if (!current) return;
    const latest = findGroup(current, group.id);
    const trimmed = name.trim();
    if (!latest || latest.name === trimmed) return;
    applyDoc(updateGroup(current, group.id, { name: trimmed }));
  }, [applyDoc]);

  const savePreset = useCallback((node: TextNode, name: string) => {
    setSetting("canvas_presets", [...values.canvas_presets, presetFromNode(node, name)]);
  }, [setSetting, values.canvas_presets]);

  const renamePreset = useCallback((preset: CanvasPreset, name: string) => {
    setSetting(
      "canvas_presets",
      values.canvas_presets.map((item) => (item.id === preset.id ? { ...item, name } : item)),
    );
  }, [setSetting, values.canvas_presets]);

  const handlePresetContextMenu = useCallback((preset: CanvasPreset, event: React.MouseEvent) => {
    openContextMenu(event, [
      {
        label: t["menu.rename"],
        icon: <TextCursorInput size={14} />,
        onClick: () => setPresetForRename(preset),
      },
      {
        label: t["canvas.deletePreset"],
        icon: <Trash2 size={14} />,
        danger: true,
        onClick: () => setPresetForDelete(preset),
      },
    ]);
  }, [openContextMenu, t]);

  const commitText = useCallback((id: string, text: string) => {
    setEditingId(null);
    const current = docRef.current;
    if (!current) return;
    const node = findNode(current, id);
    const nextText = text.trim();
    if (node?.kind !== "text" || node.text === nextText) return;
    applyDoc(updateSizedNode(current, id, { text: nextText }));
  }, [applyDoc]);

  const moveEdgeLabel = useCallback((id: string, position: number) => {
    const current = docRef.current;
    if (!current) return;
    const edge = findEdge(current, id);
    if (!edge) return;
    const next = sanitizeLabelPosition(position);
    if (edge.labelPosition === next) return;
    applyDoc(updateEdge(current, id, { labelPosition: next }));
  }, [applyDoc]);

  const moveMany = useCallback((moves: NodeMove[]) => {
    const current = docRef.current;
    if (!current) return;
    const groupIds = new Set(current.groups.map((group) => group.id));
    const groupMoves = moves.filter((move) => groupIds.has(move.id));
    const nodeMoves = moves.filter((move) => !groupIds.has(move.id));
    let next = current;
    if (nodeMoves.length > 0) next = updateNodes(next, nodeMoves);
    if (groupMoves.length > 0) next = updateGroups(next, groupMoves);
    if (next !== current) applyDoc(next);
  }, [applyDoc]);

  const insertCopy = useCallback((fragment: CanvasFragment, position?: BoardInsertPosition) => {
    const current = docRef.current;
    if (!current) return;
    const result = insertFragment(current, fragment, position);
    applyDoc(result.doc);
    setSelectedIds(result.ids);
    setSelectedEdgeIds(new Set());
    setEditingId(null);
    setTool("select");
  }, [applyDoc]);

  // Async previews can change size without a user edit. Keep geometry current
  // for alignment, grouping and the next save, without creating undo entries.
  const measureObjects = useCallback((sizes: ReadonlyMap<string, ElementSize>) => {
    const current = docRef.current;
    if (!current) return;
    let changed = false;
    const nodes = current.nodes.map(node => {
      const size = node.kind === "object" && !node.photoSized && sizes.get(node.id);
      if (!size || (node.width === size.width && node.height === size.height)) return node;
      changed = true;
      return { ...node, ...size };
    });
    if (!changed) return;
    docRef.current = { ...current, nodes };
    setDoc(docRef.current);
  }, []);

  const resizeEnd = useCallback((id: string, bounds: NodeBounds) => {
    const current = docRef.current;
    if (!current) return;
    const node = findNode(current, id);
    if (node) {
      if (
        node.x === bounds.x && node.y === bounds.y
        && node.width === bounds.width && node.height === bounds.height
      ) return;
      if (node.kind === "object") {
        if (parseObjectUri(node.target.uri)?.kind !== "media") return;
        const next = updateSizedNode(current, id, bounds);
        const resized = findNode(next, id);
        if (resized?.kind === "object") resized.photoSized = true;
        return applyDoc(next);
      }
      if (node.kind === "image") return applyDoc(updateSizedNode(current, id, bounds));
      const manualMinHeight = bounds.height === node.height
        ? node.manualMinHeight ?? MIN_NODE_HEIGHT
        : bounds.height;
      applyDoc(updateSizedNode(current, id, { ...bounds, manualMinHeight }));
      return;
    }
    const group = findGroup(current, id);
    if (!group) return;
    if (
      group.x === bounds.x && group.y === bounds.y
      && group.width === bounds.width && group.height === bounds.height
    ) return;
    applyDoc(updateGroup(current, id, bounds));
  }, [applyDoc]);

  const connect = useCallback((connection: Connection) => {
    const current = docRef.current;
    if (!current) return;
    if (connection.source === connection.target) return;
    if (!connection.sourceHandle || !connection.targetHandle) return;
    if (hasConnection(current, connection.source, connection.target, connection.sourceHandle, connection.targetHandle)) return;
    applyDoc(addEdge(current, {
      id: newEdgeId(),
      source: connection.source,
      target: connection.target,
      sourceHandle: connection.sourceHandle,
      targetHandle: connection.targetHandle,
      label: "",
      labelPosition: DEFAULT_EDGE_LABEL_POSITION,
      ...values.canvas_edge_style,
    }));
  }, [applyDoc, values.canvas_edge_style]);

  const patchNode = useCallback((id: string, patch: CanvasNodePatch) => {
    const current = docRef.current;
    if (!current) return;
    applyDoc(updateSizedNode(current, id, patch));
  }, [applyDoc]);

  const patchEdge = useCallback((id: string, patch: CanvasEdgePatch) => {
    const current = docRef.current;
    if (!current) return;
    if (patch.bends && patch.bends.length > MAX_EDGE_BENDS) {
      showToast(t["canvas.tooManyBends"], "error");
      return;
    }
    const edge = findEdge(current, id);
    if (!edge) return;
    const unchanged = (Object.keys(patch) as (keyof CanvasEdgePatch)[])
      .every((key) => edge[key] === patch[key]);
    if (unchanged) return;
    applyDoc(updateEdge(current, id, patch));
    if (Object.keys(patch).some((key) => key in values.canvas_edge_style)) {
      setSetting("canvas_edge_style", normalizeEdgeStyle({ ...edge, ...patch }));
    }
  }, [applyDoc, setSetting, values.canvas_edge_style, showToast, t]);

  const patchFrame = useCallback((id: string, patch: CanvasGroupPatch) => {
    const current = docRef.current;
    if (!current) return;
    const frame = findGroup(current, id);
    if (!frame) return;
    const unchanged = (Object.keys(patch) as (keyof CanvasGroupPatch)[])
      .every((key) => frame[key] === patch[key]);
    if (unchanged) return;
    applyDoc(updateGroup(current, id, patch));
  }, [applyDoc]);

  const { lookup, openTarget: openObject } = useObjectActions();

  // Repeated pastes at the same viewport center should stay individually selectable.
  const place = useCallback((position: BoardInsertPosition, width: number, height: number) => {
    let x = Math.round(position.x - width / 2);
    let y = Math.round(position.y - height / 2);
    const nodes = docRef.current?.nodes ?? [];
    for (let i = 0; i < 12 && nodes.some(node => Math.abs(node.x - x) < 8 && Math.abs(node.y - y) < 8); i++) {
      x += 28;
      y += 28;
    }
    return { x, y };
  }, []);

  const placeObject = useCallback((target: CanvasTarget, position: BoardInsertPosition) => {
    if (parseObjectUri(target.uri)?.kind === "media") target = { ...target, title: "" };
    setPicker(undefined);
    const current = docRef.current;
    if (!current) return;
    const id = newCanvasId();
    applyDoc(addNode(current, {
      id, kind: "object", display: "preview", target, caption: "", notes: "", color: "",
      width: NODE_WIDTH, height: NODE_HEIGHT, ...place(position, NODE_WIDTH, NODE_HEIGHT),
    }));
    setSelectedIds(new Set([id]));
    setSelectedEdgeIds(new Set());
  }, [applyDoc, place]);

  const center = useCallback(() => {
    const view = docRef.current?.viewport ?? { x: 0, y: 0, zoom: 1 };
    const pane = rootRef.current?.querySelector(".react-flow") ?? rootRef.current;
    return {
      x: ((pane?.clientWidth ?? 0) / 2 - view.x) / view.zoom,
      y: ((pane?.clientHeight ?? 0) / 2 - view.y) / view.zoom,
    };
  }, []);

  const insertImages = useCallback(async (position: BoardInsertPosition, files?: File[]) => {
    const nodes: CanvasNode[] = [];
    for (const file of files ?? [null]) {
      try {
        if (canvasPath !== activePath.current) return;
        const ext = file ? imageExtension(file) : undefined;
        if (file && file.size > 25 * 1024 * 1024) throw Error("FILE_TOO_LARGE");
        if (file && !ext) throw Error("INVALID_IMAGE");
        const src = file && ext
          ? await window.desktop.saveAttachment(vaultPath, ext, await file.arrayBuffer())
          : await window.desktop.pickAttachment(vaultPath);
        if (!src) return;
        if (!isBoardImage(src)) throw Error("INVALID_IMAGE");
        const bitmap = new Image();
        bitmap.src = vaultFileUrl(vaultPath, src, vaultPath);
        await bitmap.decode();
        const scale = Math.min(480 / bitmap.naturalWidth, 360 / bitmap.naturalHeight, 1);
        const width = Math.max(120, Math.round(bitmap.naturalWidth * scale));
        const height = Math.max(44, Math.round(bitmap.naturalHeight * scale));
        nodes.push({
          kind: "image", src, id: newCanvasId(), width, height, target: null,
          ...place({ x: position.x + nodes.length * 32, y: position.y + nodes.length * 32 }, width, height),
          color: "", notes: "", caption: "",
        });
      } catch {
        showToast(t["image.failed"], "error");
      }
    }
    const current = docRef.current;
    if (!current || !nodes.length || canvasPath !== activePath.current) return;
    applyDoc({ ...current, nodes: [...current.nodes, ...nodes] });
    setSelectedIds(new Set(nodes.map(node => node.id)));
    setSelectedEdgeIds(new Set());
  }, [canvasPath, vaultPath, showToast, t, applyDoc, place]);

  const pastePointRef = useRef<(() => BoardInsertPosition | null) | null>(null);
  const lastPaste = useRef<{ point: BoardInsertPosition; count: number; path: string; source: string } | null>(null);

  const pasteData = useCallback(async (data: DataTransfer, point: BoardInsertPosition) => {
    if (status !== "ready" || activePath.current !== canvasPath) return;
    const snapshot = readCanvasFragment(data, vaultPath);
    if (snapshot === "unavailable") return showToast(t["canvas.clipboardUnavailable"], "error");
    const files = Array.from(data.files).filter(isImageInput);
    const text = data.getData("text/plain").replace(/\r\n?/g, "\n");
    const uri = text.trim();
    if (!snapshot && !files.length && !uri) return;
    const source = snapshot?.token ?? (files.length ? files.map(file => file.name + file.size).join() : text);
    const last = lastPaste.current;
    const count = last && last.path === canvasPath && last.source === source
      && last.point.x === point.x && last.point.y === point.y ? last.count + 1 : 0;
    lastPaste.current = { point, count, path: canvasPath, source };
    const position = { x: point.x + count * 24, y: point.y + count * 24 };
    const resolveLink = async (link: string) => {
      const entry = await lookup(link);
      if (!entry || activePath.current !== canvasPath) return;
      if (entry.hint && normalizePath(entry.hint.path) === normalizePath(canvasPath)) {
        showToast(t["canvas.selfPaste"], "error");
        return;
      }
      return entry;
    };
    if (snapshot) {
      const { fragment } = snapshot;
      // A board referenced on the source board may itself be the destination.
      if (snapshot.board !== normalizePath(canvasPath)) {
        const links = new Set(fragment.nodes.flatMap(node =>
          node.kind === "object" && parseObjectUri(node.target.uri)?.kind === "canvas" ? [node.target.uri] : []));
        for (const link of links) {
          if (!await resolveLink(link)) return;
        }
      }
      insertCopy(fragment, position);
    } else if (files.length) {
      await insertImages(position, files);
    } else if (parseObjectUri(uri)) {
      const entry = await resolveLink(uri);
      if (!entry) return;
      placeObject({ kind: "object", uri, title: entry.title }, position);
    } else {
      const current = docRef.current;
      if (!current) return;
      const node = createNode({ text });
      const size = cardSize(node);
      applyDoc(addNode(current, { ...node, ...size, ...place(position, size.width, size.height) }));
      setSelectedIds(new Set([node.id]));
      setSelectedEdgeIds(new Set());
    }
    setTool("select");
  }, [status, canvasPath, vaultPath, showToast, t, lookup, insertCopy, insertImages, placeObject, applyDoc, place]);

  function paste(event: React.ClipboardEvent<HTMLDivElement>) {
    if (status !== "ready" || !event.currentTarget.contains(event.target as Node)
      || (event.target as HTMLElement).closest("input, textarea, select, [contenteditable=true]")) return;
    event.preventDefault();
    void pasteData(event.clipboardData, pastePointRef.current?.() ?? center());
  }

  const openTarget = useCallback((id: string) => {
    const current = docRef.current;
    if (!current) return;
    const node = findNode(current, id);
    if (!node || node.kind === "text") return;
    if (node.kind === "object" && parseObjectUri(node.target.uri)?.kind !== "media") {
      void openObject(node.target.uri);
      return;
    }
    // Freeze the spatial order for this viewing session. Never deduplicate by URL.
    const items: ViewerSequence["items"] = [];
    let index = -1;
    for (const card of [...current.nodes].sort((a, b) => a.y - b.y || a.x - b.x)) {
      if (card.id === id) index = items.length;
      if (card.kind === "text") continue;
      const alt = card.caption.trim() || undefined;
      if (card.kind === "image") {
        items.push({ src: vaultFileUrl(vaultPath, card.src, vaultPath), alt });
      } else {
        const ref = parseObjectUri(card.target.uri);
        if (ref?.kind === "media") items.push({ ref, alt });
      }
    }
    if (index >= 0) setImage({ items, index });
  }, [openObject, vaultPath]);

  const deleteIds = useCallback((ids: string[], edgeIds: string[]) => {
    const current = docRef.current;
    if (!current) return;
    const groupIds = new Set(current.groups.map((group) => group.id));
    const nodeIds = ids.filter((id) => !groupIds.has(id));
    const removedGroupIds = ids.filter((id) => groupIds.has(id));
    let next = current;
    if (nodeIds.length > 0) next = removeNodes(next, new Set(nodeIds));
    if (removedGroupIds.length > 0) next = removeGroups(next, new Set(removedGroupIds));
    if (edgeIds.length > 0) next = removeEdges(next, new Set(edgeIds));
    if (next === current) return;
    applyDoc(next);
    setSelectedIds(new Set());
    setSelectedEdgeIds(new Set());
    setEditingId(null);
  }, [applyDoc]);

  const selectionCommand = useCallback(async (action: "copy" | "cut" | "duplicate", ids: string[]) => {
    const current = docRef.current;
    if (!current || status !== "ready" || activePath.current !== canvasPath) return;
    const fragment = copySelection(current, new Set(ids));
    if (!fragment) return;
    if (action === "duplicate") return insertCopy(fragment);
    try {
      const written = await writeCanvasClipboard(vaultPath, canvasPath, fragment);
      if (action !== "cut" || !written || activePath.current !== canvasPath) return;
      // Clipboard managers can strip HTML, leaving only plain text. Do not
      // delete the source unless the paste path can recover this exact graph.
      const saved = readCanvasFragment(await readClipboard(true), vaultPath);
      if (activePath.current !== canvasPath) return;
      if (!saved || saved === "unavailable" || saved.fragment !== fragment) {
        return showToast(t["canvas.clipboardFailed"], "error");
      }
      // Never remove a newer edit while waiting for OS clipboard access.
      if (docRef.current !== current) return showToast(t["canvas.cutChanged"], "error");
      deleteIds([...fragment.nodes, ...fragment.groups].map(item => item.id), []);
    } catch {
      showToast(t["canvas.clipboardFailed"], "error");
    }
  }, [status, canvasPath, vaultPath, showToast, t, insertCopy, deleteIds]);

  const duplicateBound = Object.values(values.shortcuts).includes("Ctrl+D");
  const selectionMenu = useCallback((ids: string[]): MenuItem[] => [
    { label: t["menu.cut"], shortcut: "Ctrl+X", icon: <Scissors size={14} />, onClick: () => selectionCommand("cut", ids) },
    { label: t["menu.copy"], shortcut: "Ctrl+C", icon: <Copy size={14} />, onClick: () => selectionCommand("copy", ids) },
    { label: t["canvas.duplicateCard"], shortcut: duplicateBound ? undefined : "Ctrl+D", icon: <CopyPlus size={14} />,
      onClick: () => selectionCommand("duplicate", ids) },
    menuSeparator,
  ], [duplicateBound, selectionCommand, t]);

  const deleteSelection = useCallback(() => {
    deleteIds([...selectedIds], [...selectedEdgeIds]);
  }, [deleteIds, selectedEdgeIds, selectedIds]);

  const selectAll = useCallback(() => {
    const current = docRef.current;
    if (!current) return;
    setSelectedIds(new Set([
      ...current.nodes.map((node) => node.id),
      ...current.groups.map((group) => group.id),
    ]));
    setSelectedEdgeIds(new Set());
  }, []);

  const applyHistoryDoc = useCallback((next: CanvasDoc) => {
    lastPaste.current = null;
    // Undo restores edits, not stale bounds captured before a preview loaded.
    const live = new Map(docRef.current?.nodes.map(node => [node.id, node]));
    next = { ...next, nodes: next.nodes.map(node => {
      const current = live.get(node.id);
      if (node.kind !== "object" || current?.kind !== "object" || node.photoSized || current.photoSized
        || current.target.uri !== node.target.uri) return node;
      return { ...node, width: current.width, height: current.height };
    }) };
    revisionRef.current += 1;
    docRef.current = next;
    setDoc(next);
    markDirty(true);
    setEditingId(null);
    setSelectedIds((previous) => {
      const kept = [...previous].filter((id) => findNode(next, id) !== undefined || findGroup(next, id) !== undefined);
      return kept.length === previous.size ? previous : new Set(kept);
    });
    setSelectedEdgeIds((previous) => {
      const kept = [...previous].filter((id) => next.edges.some((edge) => edge.id === id));
      return kept.length === previous.size ? previous : new Set(kept);
    });
  }, [markDirty]);

  const undo = useCallback(() => {
    const current = docRef.current;
    if (!current) return;
    const result = undoHistory(historyRef.current, current);
    if (!result) return;
    historyRef.current = result.history;
    applyHistoryDoc(result.doc);
  }, [applyHistoryDoc]);

  const redo = useCallback(() => {
    const current = docRef.current;
    if (!current) return;
    const result = redoHistory(historyRef.current, current);
    if (!result) return;
    historyRef.current = result.history;
    applyHistoryDoc(result.doc);
  }, [applyHistoryDoc]);

  const startEdit = useCallback((id: string) => {
    const node = docRef.current && findNode(docRef.current, id);
    if (node && node.kind !== "text") return openTarget(id);
    setEditingId(id);
    setSelectedIds(new Set([id]));
    setSelectedEdgeIds(new Set());
    setDetailOpen(true);
  }, [openTarget]);

  const fitView = useCallback(() => setFitSignal((value) => value + 1), []);

  const editSingleSelection = () => {
    if (selectedIds.size !== 1) return;
    const id = [...selectedIds][0];
    const current = docRef.current;
    const group = current ? findGroup(current, id) : undefined;
    if (group) {
      setGroupForRename({ ...group });
      return;
    }
    startEdit(id);
  };

  const insertObject = () => {
    chooseTool("select");
    setPicker(center());
  };
  const pickImage = () => {
    chooseTool("select");
    void insertImages(center());
  };
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (!event.currentTarget.contains(target) || target.closest("input, textarea, select, [contenteditable='true']")) return;
    const modifier = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (modifier && !event.altKey && !event.shiftKey && !event.nativeEvent.isComposing
      && (key === "c" || key === "x" || (key === "d" && !duplicateBound)) && selectedIds.size) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) void selectionCommand(key === "c" ? "copy" : key === "x" ? "cut" : "duplicate", [...selectedIds]);
      return;
    }
    if (modifier && key === "s") {
      event.preventDefault();
      event.stopPropagation();
      void doSave(false);
      return;
    }
    if (modifier && key === "z") {
      event.preventDefault();
      event.stopPropagation();
      if (event.shiftKey) redo();
      else undo();
      return;
    }
    if (modifier && key === "y") {
      event.preventDefault();
      event.stopPropagation();
      redo();
      return;
    }
    if (modifier && key === "a") {
      event.preventDefault();
      event.stopPropagation();
      selectAll();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    if (status === "ready" && !event.nativeEvent.isComposing && !event.shiftKey && !event.repeat && !editingId) {
      const commands: Record<string, () => void> = {
        v: () => chooseTool("select"), h: () => chooseTool("pan"),
        t: () => chooseTool("text"), f: () => chooseTool("frame"),
        o: insertObject, i: pickImage,
      };
      if (Object.prototype.hasOwnProperty.call(commands, key)) {
        event.preventDefault();
        commands[key]();
        return;
      }
    }
    switch (event.key) {
      case "Delete":
      case "Backspace":
        event.preventDefault();
        deleteSelection();
        break;
      case "F2":
        if (selectedIds.size === 1) {
          event.preventDefault();
          editSingleSelection();
        }
        break;
      case "Enter":
        if (editingId) break;
        if (selectedIds.size === 1) {
          event.preventDefault();
          editSingleSelection();
        }
        break;
      case "Escape":
        if (tool !== "select" || presetsOpen) {
          chooseTool("select");
          break;
        }
        setSelectedIds(new Set());
        setSelectedEdgeIds(new Set());
        break;
      default:
        break;
    }
  };

  const selectedNodes = useMemo(
    () => (doc ? doc.nodes.filter((node) => selectedIds.has(node.id)) : []),
    [doc, selectedIds],
  );

  const selectedNode: CanvasNode | null = doc && selectedNodes.length === 1 ? selectedNodes[0] : null;

  const selectedFrame: CanvasGroup | null = useMemo(
    () => (doc && selectedIds.size === 1 ? findGroup(doc, [...selectedIds][0]) ?? null : null),
    [doc, selectedIds],
  );

  const selectedEdge = useMemo(
    () => (doc && selectedEdgeIds.size === 1 ? findEdge(doc, [...selectedEdgeIds][0]) ?? null : null),
    [doc, selectedEdgeIds],
  );

  const hasDetailTarget = selectedNode !== null || selectedEdge !== null || selectedFrame !== null;
  const detailVisible = detailOpen && hasDetailTarget;
  const emptyBoard = doc?.nodes.length === 0 && doc.groups.length === 0;
  useEffect(() => {
    if (!notesRequest) return;
    if (selectedNode?.id === notesRequest) notesRef.current?.focus();
    setNotesRequest(null);
  }, [notesRequest, selectedNode?.id]);

  // Undo, reload and selection changes can unmount an input without a blur.
  useEffect(() => {
    setPreview(null);
  }, [editingId, selectedNode?.id, viewKey, detailVisible]);

  const alignIds = useCallback((ids: string[], mode: AlignMode) => {
    const current = docRef.current;
    if (!current) return;
    const idSet = new Set(ids);
    const targets = current.nodes.filter((node) => idSet.has(node.id));
    if (targets.length < 2) return;
    const moves = alignNodes(targets, mode);
    if (moves.length > 0) applyDoc(updateNodes(current, moves));
  }, [applyDoc]);

  const distributeIds = useCallback((ids: string[], mode: DistributeMode) => {
    const current = docRef.current;
    if (!current) return;
    const idSet = new Set(ids);
    const targets = current.nodes.filter((node) => idSet.has(node.id));
    if (targets.length < 3) return;
    const moves = distributeNodes(targets, mode);
    if (moves.length > 0) applyDoc(updateNodes(current, moves));
  }, [applyDoc]);

  const alignSelection = useCallback((mode: AlignMode) => {
    alignIds([...selectedIds], mode);
  }, [alignIds, selectedIds]);

  const distributeSelection = useCallback((mode: DistributeMode) => {
    distributeIds([...selectedIds], mode);
  }, [distributeIds, selectedIds]);

  const handleNodeContextMenu = useCallback((id: string, event: React.MouseEvent) => {
    const current = docRef.current;
    if (!current) return;
    const group = findGroup(current, id);
    if (group) {
      const wasSelected = selectedIds.has(id);
      if (!wasSelected) {
        setSelectedIds(new Set([id]));
        setSelectedEdgeIds(new Set());
      }
      const ids = wasSelected ? [...selectedIds] : [id];
      const edgeIds = wasSelected ? [...selectedEdgeIds] : [];
      openContextMenu(event, [
        ...selectionMenu(ids),
        {
          label: t["canvas.renameGroup"],
          icon: <TextCursorInput size={14} />,
          onClick: () => setGroupForRename({ ...group }),
        },
        buildColorMenuItem(t, {
          label: t["canvas.frameColor"],
          clearable: true,
          current: group.color,
          onSelect: (color) => {
            const latest = docRef.current;
            if (!latest) return;
            applyDoc(updateGroup(latest, id, { color }));
          },
        }),
        menuSeparator,
        {
          label: ids.length + edgeIds.length > 1 ? t["canvas.deleteSelected"] : t["canvas.deleteGroup"],
          icon: <Trash2 size={14} />,
          danger: true,
          onClick: () => deleteIds(ids, edgeIds),
        },
      ], { preserveFocus: true });
      return;
    }
    const node = findNode(current, id);
    if (!node) return;
    // Right-clicking an unselected card selects it alone; right-clicking one of
    // several selected cards keeps the group so the menu can act on all of them.
    const wasSelected = selectedIds.has(id);
    if (!wasSelected) {
      setSelectedIds(new Set([id]));
      setSelectedEdgeIds(new Set());
    }
    const selectionIds = wasSelected ? [...selectedIds] : [id];
    const nodeIds = selectionIds.filter((nodeId) => findGroup(current, nodeId) === undefined);
    const edgeIds = wasSelected ? [...selectedEdgeIds] : [];
    const multi = nodeIds.length > 1;

    const items: MenuItem[] = [
      ...selectionMenu(selectionIds),
      {
        label: node.kind === "text" ? t["canvas.editText"] : t["embed.open"],
        icon: node.kind === "text" ? <Pencil size={14} /> : <ExternalLink size={14} />,
        onClick: () => startEdit(id),
      },
    ];
    if (!multi) {
      items.push(buildColorMenuItem(t, {
        label: t["canvas.cardColor"],
        clearable: true,
        current: node.color,
        onSelect: (color) => patchNode(id, { color }),
      }));
      if (node.kind === "text") items.push({
        label: t["canvas.fitContent"],
        icon: <Maximize2 size={14} />,
        onClick: () => patchNode(id, { manualMinHeight: null }),
      }, {
        label: t["canvas.savePreset"],
        icon: <BookmarkPlus size={14} />,
        onClick: () => {
          if (values.canvas_presets.length >= MAX_CANVAS_PRESETS) {
            showToast(t["canvas.presetFull"], "error");
            return;
          }
          setPresetForSave(node);
        },
      });
    }
    if (nodeIds.length >= 2) {
      items.push({
        label: t["canvas.align"],
        icon: <AlignStartVertical size={14} />,
        children: [
          { label: t["canvas.alignLeft"], icon: <AlignStartVertical size={14} />, onClick: () => alignIds(nodeIds, "left") },
          { label: t["canvas.alignCenterX"], icon: <AlignCenterVertical size={14} />, onClick: () => alignIds(nodeIds, "centerX") },
          { label: t["canvas.alignRight"], icon: <AlignEndVertical size={14} />, onClick: () => alignIds(nodeIds, "right") },
          { label: t["canvas.alignTop"], icon: <AlignStartHorizontal size={14} />, onClick: () => alignIds(nodeIds, "top") },
          { label: t["canvas.alignCenterY"], icon: <AlignCenterHorizontal size={14} />, onClick: () => alignIds(nodeIds, "centerY") },
          { label: t["canvas.alignBottom"], icon: <AlignEndHorizontal size={14} />, onClick: () => alignIds(nodeIds, "bottom") },
        ],
      });
    }
    if (nodeIds.length >= 3) {
      items.push({
        label: t["canvas.distribute"],
        icon: <AlignHorizontalSpaceBetween size={14} />,
        children: [
          { label: t["canvas.distributeX"], icon: <AlignHorizontalSpaceBetween size={14} />, onClick: () => distributeIds(nodeIds, "horizontal") },
          { label: t["canvas.distributeY"], icon: <AlignVerticalSpaceBetween size={14} />, onClick: () => distributeIds(nodeIds, "vertical") },
        ],
      });
    }
    items.push(menuSeparator, {
      label: selectionIds.length + edgeIds.length > 1
        ? t["canvas.deleteSelected"]
        : t["canvas.deleteCard"],
      icon: <Trash2 size={14} />,
      danger: true,
      onClick: () => deleteIds(selectionIds, edgeIds),
    });
    openContextMenu(event, items, { preserveFocus: true });
  }, [
    alignIds, applyDoc, deleteIds, distributeIds, selectionMenu, openContextMenu, patchNode,
    showToast, selectedEdgeIds, selectedIds, startEdit, t, values.canvas_presets,
  ]);

  const handleEdgeContextMenu = useCallback((id: string, event: React.MouseEvent) => {
    const current = docRef.current;
    if (!current) return;
    const edge = findEdge(current, id);
    if (!edge) return;
    const wasSelected = selectedEdgeIds.has(id);
    if (!wasSelected) {
      setSelectedIds(new Set());
      setSelectedEdgeIds(new Set([id]));
    }
    const edgeIds = wasSelected ? [...selectedEdgeIds] : [id];
    const items: MenuItem[] = [
      buildColorMenuItem(t, {
        label: t["canvas.edgeColor"],
        clearable: true,
        current: edge.color,
        onSelect: (color) => patchEdge(id, { color }),
      }),
      {
        label: t["canvas.strokeWidth"],
        icon: <Weight size={14} />,
        children: EDGE_WIDTHS.map((width) => ({
          label: t[EDGE_WIDTH_LABEL_KEYS[width]],
          checked: edge.strokeWidth === width,
          onClick: () => patchEdge(id, { strokeWidth: width }),
        })),
      },
      {
        label: t["canvas.lineStyle"],
        icon: <Spline size={14} />,
        children: LINE_STYLES.map((style) => ({
          label: t[LINE_STYLE_KEYS[style]],
          checked: edge.lineStyle === style,
          onClick: () => patchEdge(id, { lineStyle: style }),
        })),
      },
      {
        label: t["canvas.edgePath"],
        icon: <Route size={14} />,
        children: EDGE_PATHS.map((pathType) => ({
          label: t[`canvas.edge.${pathType}`],
          checked: edge.pathType === pathType,
          onClick: () => patchEdge(id, { pathType }),
        })),
      },
      menuSeparator,
      ...(["sourceEnd", "targetEnd"] as const).map((key) => ({
        label: t[`canvas.${key}`],
        icon: key === "sourceEnd" ? <ArrowLeftFromLine size={14} /> : <ArrowRightToLine size={14} />,
        children: EDGE_ENDS.map((value) => ({
          label: t[`canvas.edge.${value}`],
          checked: edge[key] === value,
          onClick: () => patchEdge(id, { [key]: value }),
        })),
      })),
      ...(edge.sourceEnd === edge.targetEnd ? [] : [{
        label: t["canvas.swapEnds"],
        icon: <ArrowRightLeft size={14} />,
        onClick: () => patchEdge(id, { sourceEnd: edge.targetEnd, targetEnd: edge.sourceEnd }),
      }]),
      menuSeparator,
      {
        label: edgeIds.length > 1 ? t["canvas.deleteSelected"] : t["canvas.deleteEdge"],
        icon: <Trash2 size={14} />,
        danger: true,
        onClick: () => deleteIds([], edgeIds),
      },
    ];
    openContextMenu(event, items);
  }, [deleteIds, openContextMenu, patchEdge, selectedEdgeIds, t]);

  const handlePaneContextMenu = useCallback((
    event: React.MouseEvent,
    position: BoardInsertPosition,
  ) => {
    if (!docRef.current) return;
    const nodeIds = [...selectedIds];
    const edgeIds = [...selectedEdgeIds];
    const items: MenuItem[] = [
      {
        label: t["menu.paste"], shortcut: "Ctrl+V", icon: <Clipboard size={14} />,
        onClick: () => readClipboard(true).then(data => pasteData(data, position))
          .catch(() => showToast(t["menu.clipboardFailed"], "error")),
      },
      menuSeparator,
      {
        label: t["canvas.addCard"],
        icon: <Plus size={14} />,
        onClick: () => insertAt(position),
      },
      { label: t["canvas.insertObject"], icon: <AtSign size={14} />, onClick: () => setPicker(position) },
      { label: t["canvas.insertImage"], icon: <ImagePlus size={14} />, onClick: () => void insertImages(position) },
      {
        label: t["canvas.addGroup"],
        icon: <Frame size={14} />,
        onClick: () => insertGroupAt(position),
      },
      menuSeparator,
      {
        label: t["menu.selectAll"], shortcut: "Ctrl+A",
        icon: <BoxSelect size={14} />,
        onClick: selectAll,
      },
      {
        label: t["canvas.fitView"],
        icon: <Maximize2 size={14} />,
        onClick: fitView,
      },
    ];
    if (nodeIds.length + edgeIds.length > 0) {
      items.push(menuSeparator, {
        label: t["canvas.deleteSelected"],
        icon: <Trash2 size={14} />,
        danger: true,
        onClick: () => deleteIds(nodeIds, edgeIds),
      });
    }
    openContextMenu(event, items, { preserveFocus: true });
  }, [
    pasteData, showToast, deleteIds, fitView, insertImages, insertAt, insertGroupAt, openContextMenu, selectAll, selectedEdgeIds,
    selectedIds, t,
  ]);

  const toolbar = useMemo<ToolbarContribution>(() => ({
    parent: toolbarTitle.parent,
    title: (
      <>
        {toolbarTitle.title}
        {status === "ready" && <RenameButton onClick={() => setRenaming(true)} />}
      </>
    ),
    subtitle: <SaveStatus progress={saveProgress} dirty={dirty} />,
    actions: (
      <ToolbarGroup>
        <ToolbarFileActions location={{ kind: "canvas", root: vaultPath, path: canvasPath }} />
        <ToolbarSplitButton active={splitOpen} onClick={onToggleSplit} />
      </ToolbarGroup>
    ),
  }), [
    vaultPath, canvasPath, dirty, toolbarTitle,
    onToggleSplit, saveProgress, splitOpen, status, t, title,
  ]);

  useToolbarContribution(toolbarScope, toolbar);

  const handleMouseDown = (event: React.MouseEvent) => {
    const target = event.target as HTMLElement;
    if (!event.currentTarget.contains(target) || target.closest("input, textarea, select, [contenteditable='true']")) return;
    rootRef.current?.focus();
  };

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      role="application"
      onPaste={paste}
      onKeyDown={handleKeyDown}
      onMouseDown={handleMouseDown}
      className={`${desk.materials} ${desk.stock} ${styles.board} relative h-full w-full outline-none [container-type:size]`}
    >
      {status === "loading" && <PendingContent />}

      {(status === "missing" || status === "error") && (
        <EmptyState
          size="module"
          fill
          icon={<DataIssueIndicator size={28} reason={status === "missing" ? "missing" : failure} />}
          description={status === "missing" ? t["canvas.missing"] : t["canvas.loadFailed"]}
          actions={<>
            {!dirty && <Button size="sm" onClick={() => void load()}>{t["maintenance.recheck"]}</Button>}
            <Button variant="ghost" size="sm" onClick={onClose}>
              {t["editor.closeTab"]}
            </Button>
          </>}
        />
      )}

      {status === "ready" && doc && (
        <>
          <BoardFlow
            pastePointRef={pastePointRef}
            gridPreview={gridPreview}
            key={viewKey}
            doc={doc}
            selectedIds={selectedIds}
            selectedEdgeIds={selectedEdgeIds}
            editingId={editingId}
            preview={preview}
            onPreviewText={previewText}
            placeholder={t["canvas.textPlaceholder"]}
            groupPlaceholder={t["canvas.groupDefault"]}
            tool={tool}
            onFit={fitView}
            onGridPreview={setGridPreview}
            focusRequest={focusRequest}
            fitSignal={fitSignal}
            insertSignal={insertSignal}
            showMiniMap={!detailVisible && !emptyBoard}
            onSelectionChange={handleSelectionChange}
            onFocusItem={() => setDetailOpen(true)}
            onOpenNotes={(id) => {
              handleSelectionChange([id], []);
              setNotesRequest(id);
            }}
            onStartEdit={startEdit}
            onCommitText={(id, text) => { setPreview(null); commitText(id, text); }}
            onCancelEdit={() => { setPreview(null); setEditingId(null); }}
            onOpenTarget={openTarget}
            onMoveMany={moveMany}
            onResizeEnd={resizeEnd}
            onMeasureObjects={measureObjects}
            onConnect={connect}
            onMoveEdgeLabel={moveEdgeLabel}
            onPatchEdge={patchEdge}
            onNodeContextMenu={handleNodeContextMenu}
            onEdgeContextMenu={handleEdgeContextMenu}
            onPaneContextMenu={handlePaneContextMenu}
            onInsertAt={insertAt}
            canvasPath={canvasPath}
            onImages={insertImages}
            onDropTarget={placeObject}
            onDropPreset={insertPreset}
            onCreateGroup={insertGroup}
            onRenameGroup={openGroupRename}
            onViewportChange={handleViewportChange}
          />
          <div ref={toolsRef} className="absolute top-4 bottom-16 left-4 z-20 flex w-fit items-center pointer-events-none">
            <div data-glass-surface role="group" aria-label={t["canvas.section"]}
              className={`${styles.tray} ${styles.tools} pointer-events-auto max-h-full w-fit flex-col items-center gap-1 overflow-y-auto [&>button]:shrink-0`}>
              <Button variant="ghost" size="icon-sm" active={tool === "select"} aria-pressed={tool === "select"}
                title={shortcutTitle(t["canvas.selectMode"], "V")} onClick={() => chooseTool("select")}>
                <MousePointer2 size={17} />
              </Button>
              <Button variant="ghost" size="icon-sm" active={tool === "pan"} aria-pressed={tool === "pan"}
                title={shortcutTitle(t["canvas.panMode"], "H")} onClick={() => chooseTool("pan")}>
                <Hand size={17} />
              </Button>
              <Button variant="ghost" size="icon-sm" active={tool === "text"} aria-pressed={tool === "text"}
                title={shortcutTitle(t["canvas.addCard"], "T")} onClick={() => chooseTool(tool === "text" ? "select" : "text")}>
                <StickyNote size={17} />
              </Button>
              <Button variant="ghost" size="icon-sm" title={shortcutTitle(t["canvas.insertObject"], "O")} onClick={insertObject}>
                <AtSign size={17} />
              </Button>
              <Button variant="ghost" size="icon-sm" title={shortcutTitle(t["canvas.insertImage"], "I")} onClick={pickImage}>
                <ImagePlus size={17} />
              </Button>
              <Button variant="ghost" size="icon-sm" active={tool === "frame"} aria-pressed={tool === "frame"}
                title={shortcutTitle(t["canvas.addGroup"], "F")} onClick={() => chooseTool(tool === "frame" ? "select" : "frame")}>
                <Frame size={17} />
              </Button>
              {values.canvas_presets.length > 0 && (
                <Button variant="ghost" size="icon-sm" active={presetsOpen} aria-expanded={presetsOpen}
                  title={t["canvas.presets"]} onClick={() => { chooseTool("select"); setPresetsOpen(!presetsOpen); }}>
                  <Bookmark size={17} />
                </Button>
              )}
            </div>
            {presetsOpen && <PresetBar presets={values.canvas_presets}
              onInsert={preset => { setPresetsOpen(false); insertPreset(preset, center()); }}
              onContextMenu={handlePresetContextMenu} />}
          </div>
          {hasDetailTarget && !detailVisible && (
            <Button variant="soft" size="icon-sm" className="!absolute right-4 top-4 z-10"
              onClick={() => setDetailOpen(true)} title={t["canvas.details"]} aria-label={t["canvas.details"]}>
              <PanelRight size={16} />
            </Button>
          )}

          {tool === "select" && emptyBoard && (
            <div className={`${styles.prompt} absolute inset-x-16 top-4 bottom-16 z-10 pointer-events-none [&_button]:pointer-events-auto`}>
              <EmptyState
                size="module" fill
                icon={<span aria-hidden className={`${desk.stock} ${styles.sketch} relative grid place-items-center text-[var(--accent-text)]`}>
                  <Frame size={32} strokeWidth={1.4} />
                </span>}
                title={t["canvas.emptyBoard"]}
                description={t["canvas.emptyBoardHint"]}
                cta={{
                  label: t["canvas.addCard"], icon: <Plus size={13} />,
                  onClick: () => setInsertSignal((value) => value + 1),
                }}
              />
            </div>
          )}

          {detailVisible && selectedNode && (
            <NodeDetailPanel
              key={selectedNode.id}
              notesRef={notesRef}
              onPreviewText={previewText}
              onEndPreview={() => setPreview(null)}
              node={selectedNode}
              onChangeText={(text) => patchNode(selectedNode.id, selectedNode.kind === "text" ? { text } : { caption: text })}
              onChangeNotes={(notes) => patchNode(selectedNode.id, { notes })}
              onChangeColor={(color) => patchNode(selectedNode.id, { color })}
              onChangeAlign={(align) => patchNode(selectedNode.id, { align })}
              onChangeVAlign={(valign) => patchNode(selectedNode.id, { valign })}
              onChangeFontSize={(fontSize) => patchNode(selectedNode.id, { fontSize })}
              onChangeBold={(bold) => patchNode(selectedNode.id, { bold })}
              onClose={() => setDetailOpen(false)}
            />
          )}

          {detailVisible && selectedEdge && !selectedNode && (
            <EdgeDetailPanel
              key={selectedEdge.id}
              edge={selectedEdge}
              onPatch={(patch) => patchEdge(selectedEdge.id, patch)}
              onClose={() => setDetailOpen(false)}
            />
          )}

          {detailVisible && selectedFrame && (
            <FrameDetailPanel
              key={selectedFrame.id}
              frame={selectedFrame}
              onChangeName={(name) => patchFrame(selectedFrame.id, { name: name.trim() })}
              onChangeColor={(color) => patchFrame(selectedFrame.id, { color })}
              onChangeMoveContents={(moveContents) => patchFrame(selectedFrame.id, { moveContents })}
              onChangeLocked={(locked) => patchFrame(selectedFrame.id, { locked })}
              onClose={() => setDetailOpen(false)}
            />
          )}

          {selectedNodes.length >= 2 && (
            <SelectionToolbar
              count={selectedNodes.length}
              onAlign={alignSelection}
              onDistribute={distributeSelection}
              onCreateFrame={frameSelection}
            />
          )}

          {image && <MediaObjectViewer target={image} close={() => setImage(undefined)} />}
          {picker && (
            <ObjectPickerModal open close={() => setPicker(undefined)}
              title={t["canvas.insertObject"]}
              excludeCanvas={canvasPath}
              onReference={(uri, title) => placeObject({ kind: "object", uri, title }, picker)}
            />
          )}

        </>
      )}

      <Modal
        open={conflict}
        onClose={() => setConflict(false)}
        position="center"
        title={t["canvas.conflictTitle"]}
        icon={TriangleAlert}
        size="sm"
        footer={(
          <>
            <Button variant="secondary" size="sm" onClick={() => { setConflict(false); void load(); }}>
              {t["common.reload"]}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => { setConflict(false); void doSave(true); }}
            >
              {t["canvas.overwrite"]}
            </Button>
          </>
        )}
      >
        <p className="text-body text-primary">{t["canvas.conflictMessage"]}</p>
      </Modal>

      <RenameModal
        open={renaming}
        icon={Pencil}
        initialValue={title}
        description={t["menu.renameFileHint"]}
        onClose={() => setRenaming(false)}
        onSubmit={renameCanvas}
      />
      <RenameModal
        open={presetForSave !== null}
        title={t["canvas.savePreset"]}
        icon={BookmarkPlus}
        initialValue={presetForSave?.text.trim().split("\n")[0]?.slice(0, 24) ?? ""}
        placeholder={t["canvas.presetNamePlaceholder"]}
        onSubmit={(name) => {
          if (presetForSave) savePreset({ ...presetForSave }, name);
        }}
        onClose={() => setPresetForSave(null)}
      />

      <RenameModal
        open={presetForRename !== null}
        title={t["menu.rename"]}
        initialValue={presetForRename?.name ?? ""}
        placeholder={t["canvas.presetNamePlaceholder"]}
        onSubmit={(name) => {
          if (presetForRename) renamePreset(presetForRename, name);
        }}
        onClose={() => setPresetForRename(null)}
      />

      <ConfirmDialog
        open={presetForDelete !== null}
        title={t["canvas.deletePreset"]}
        message={t["canvas.deletePresetConfirm"].replace("{name}", presetForDelete?.name ?? "")}
        onConfirm={() => {
          if (!presetForDelete) return;
          setSetting(
            "canvas_presets",
            values.canvas_presets.filter((item) => item.id !== presetForDelete.id),
          );
        }}
        onClose={() => setPresetForDelete(null)}
      />

      <RenameModal
        open={groupForRename !== null}
        title={t["canvas.renameGroup"]}
        initialValue={groupForRename?.name ?? ""}
        placeholder={t["canvas.groupNamePlaceholder"]}
        onSubmit={(name) => {
          if (groupForRename) renameGroup(groupForRename, name);
        }}
        onClose={() => setGroupForRename(null)}
      />
    </div>
  );
}
