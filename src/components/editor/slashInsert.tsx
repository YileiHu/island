import { type KeyboardEvent, useCallback, useLayoutEffect, useRef, useState } from "react";
import { Minus } from "lucide-react";
import type { EditorView, ViewUpdate } from "@codemirror/view";
import zh from "../../i18n/zh";
import en from "../../i18n/en";
import { useSettings } from "../../lib/settings";
import { useT } from "../../i18n";
import { blockSession, focusedBlock, standaloneMarkdown } from "./blockState";
import { calloutEditor } from "./blockSession";
import { isInCode } from "./embedBlockModel";
import { mathBlockAt } from "./mathModel";
import { findFrontmatter } from "./folds";
import { insertTypes, type InsertKind } from "./insertContent";
import { paragraphOptions } from "./textToolbar";
import { prefix, replaceText } from "./textFormat";
import { insertBlockText } from "./blockActions";

interface Trigger {
  view: EditorView;
  from: number;
  to: number;
  query: string;
  doc: EditorView["state"]["doc"];
}

function trigger(update: ViewUpdate): Trigger | null {
  const { state, view } = update;
  const { head, empty } = state.selection.main;
  if (!empty || !view.hasFocus || state.selection.ranges.length > 1 || focusedBlock(state) || blockSession(state)) return null;
  const line = state.doc.lineAt(head);
  if (head !== line.to || line.length > 32 || !/^[\/／][\p{L}\d-]*$/u.test(line.text)) return null;
  if (isInCode(state, head)) return null;
  if (!state.facet(standaloneMarkdown) && (mathBlockAt(state, head)
    || (state.facet(calloutEditor) && line.number <= (findFrontmatter(state)?.toLine ?? 0)))) return null;
  return { view, from: line.from, to: head, doc: state.doc, query: line.text.slice(1).toLowerCase() };
}

export function useSlashInsert(available: boolean, objects: boolean) {
  const enabled = useSettings().values.slash_insert && available;
  // CodeMirror retains the update listener across preference changes.
  const enabledRef = useRef(enabled);
  const { t } = useT();
  const [current, setCurrent] = useState<Trigger | null>(null);
  const [index, setIndex] = useState(0);
  const [composing, setComposing] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  const active = useRef<HTMLSpanElement>(null);
  const pending = useRef<Trigger | null>(null);
  const close = useCallback(() => {
    pending.current = null;
    setCurrent(null);
  }, []);
  const update = useCallback((update: ViewUpdate) => {
    if (!enabledRef.current) return;
    if (update.focusChanged && !update.view.hasFocus && pending.current?.view === update.view) close();
    if (!update.docChanged && (!update.selectionSet || update.view.composing)) return;
    if (!update.docChanged || !update.transactions.some(tr => tr.isUserEvent("input.type") || tr.isUserEvent("delete"))) {
      if (pending.current) close();
      return;
    }
    const next = trigger(update);
    if (!next || (!pending.current && next.query)) {
      if (pending.current) close();
      return;
    }
    pending.current = next;
    setIndex(0);
    setCurrent(next);
  }, [close]);
  useLayoutEffect(() => {
    enabledRef.current = enabled;
    if (!enabled) close();
  }, [enabled, close]);
  const standalone = current?.view.state.facet(standaloneMarkdown) ?? false;
  const options = enabled && current && !composing ? [
    ...insertTypes(standalone, !!current.view.state.facet(calloutEditor), objects).map(({ kind, label, icon: Icon }) => ({
      label: t[label], icon: <Icon size={15} />, kind, dialog: true as const,
      search: [kind, zh[label], en[label],
        ...(kind === "object" || kind === "image" ? ["attachment", zh["insert.resourceGroup"]] : []),
        ...(kind === "object" ? [zh["insert.note"], zh["insert.canvas"], "note", "canvas", "pdf"] : [])].join(" "),
    })),
    ...paragraphOptions(t, standalone).filter(o => o.kind !== "paragraph").map(({ kind, label, icon }) => ({
      label, icon, kind, search: [kind, zh[`format.${kind}`], en[`format.${kind}`]].join(" "),
    })),
    { label: t["format.divider"], icon: <Minus size={15} />, kind: "divider" as const, search: "divider hr " + zh["format.divider"] },
  ].filter(o => (o.label + " " + o.search).toLowerCase().replace(/\s+/g, "").includes(current.query)) : [];
  const count = options.length;
  useLayoutEffect(() => {
    if (!current || !count || !anchor.current) return;
    const { view, from } = current;
    const place = () => {
      if (!anchor.current || !view.dom.isConnected) { close(); return; }
      const rect = view.coordsAtPos(from);
      const bounds = view.scrollDOM.getBoundingClientRect();
      if (!rect || rect.bottom < bounds.top || rect.top > bounds.bottom) { close(); return; }
      Object.assign(anchor.current.style, {
        left: rect.left + "px", top: rect.top + "px", height: rect.bottom - rect.top + "px",
      });
    };
    place();
    const onScroll = (event: Event) => {
      if (event.target instanceof Element && event.target.contains(view.contentDOM)) close();
    };
    document.addEventListener("scroll", onScroll, true);
    return () => document.removeEventListener("scroll", onScroll, true);
  }, [current, count, close]);
  useLayoutEffect(() => { active.current?.scrollIntoView({ block: "nearest" }); }, [index, current]);
  function choose(i: number, open: (view: EditorView, kind: InsertKind, from: number, to: number) => void) {
    const item = options[i];
    if (!current || !item || pending.current !== current) return;
    const { view, from, to, doc } = current;
    close();
    if (!view.dom.isConnected || view.state.doc !== doc) return;
    if (item.kind === "divider") {
      view.dispatch({ selection: { anchor: from, head: to } });
      insertBlockText(view, "---\n", 4, { isolateWithBlankLines: true });
    } else if (!("dialog" in item)) {
      replaceText(view, from, to, prefix(item.kind));
      view.focus();
    } else open(view, item.kind, from, to);
  }
  function navigate(event: KeyboardEvent, select: (i: number) => void) {
    if (!count || event.nativeEvent.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "Enter") select(index);
    else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      setIndex((index + (event.key === "ArrowDown" ? 1 : -1) + count) % count);
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }
  const bindings = (select: (index: number) => void) => ({
    onCompositionStartCapture: () => setComposing(true),
    onCompositionEndCapture: () => setComposing(false),
    onKeyDownCapture: (event: KeyboardEvent) => navigate(event, select),
  });
  return { update, anchor, active, options, index, choose, close, bindings };
}
