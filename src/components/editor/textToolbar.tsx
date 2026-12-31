import { isolateHistory } from "@codemirror/commands";
import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { Bold, Code, CodeXml, Heading1, Heading2, Heading3, Heading4, Heading5, Heading6,
  Highlighter, Italic, Link2, Link2Off, List, ListChecks, ListOrdered, Pilcrow, Quote, RemoveFormatting,
  Sigma, Strikethrough } from "lucide-react";
import type { Translation } from "../../i18n/zh";
import type { ToolbarCommands, ToolbarPrompt, ToolbarTarget } from "./blockToolbarActions";
import { blockSession, focusedBlock, standaloneMarkdown } from "./blockState";
import { calloutEditor } from "./blockSession";
import { blockAt } from "./blockModel";
import { findFrontmatter } from "./folds";
import { sectionField } from "./headingFolds";
import { normalizeTargetUrl } from "./InsertModal";
import { changeParagraph, clearFormatting, markers, paragraphs, paragraphType, replaceText,
  selectedLink, wrapInMarkers, wrapped } from "./textFormat";

const icons = { paragraph: Pilcrow, h1: Heading1, h2: Heading2, h3: Heading3, h4: Heading4, h5: Heading5,
  h6: Heading6, quote: Quote, bullet: List, ordered: ListOrdered, task: ListChecks };
const inline = [
  ["bold", Bold], ["italic", Italic], ["strike", Strikethrough],
  ["highlight", Highlighter], ["code", Code], ["math", Sigma],
] as const;

export function paragraphOptions(t: Translation, standalone = false) {
  return paragraphs.filter(kind => !standalone || kind !== "task").map(kind => {
    const Icon = icons[kind];
    return { kind, label: t[`format.${kind}`], icon: <Icon size={15} /> };
  });
}

// Pointer tracking and scrolling repeatedly measure an unchanged selection.
const eligible = new WeakMap<EditorState, boolean>();
function ordinaryText(state: EditorState) {
  const range = state.selection.main;
  if (state.readOnly || state.selection.ranges.length !== 1 || blockSession(state)
    || focusedBlock(state) || (range.empty && !selectedLink(state))) return false;
  const first = state.doc.lineAt(range.from), last = state.doc.lineAt(Math.max(range.from, range.to - 1));
  if (state.facet(calloutEditor) && first.number <= (findFrontmatter(state)?.toLine ?? 0)) return false;
  const folds = state.field(sectionField, false);
  if (folds?.keys.size && folds.rows.some(h => h.end > h.lastTitle && folds.keys.has(h.key)
    && first.number <= h.end && last.number > h.lastTitle)) return false;
  for (let n = first.number; n <= last.number; n++) {
    const line = state.doc.line(n);
    if (/^ {4}|^\t/.test(line.text) || blockAt(state, line.from)) return false;
  }
  return true;
}

export function textTarget(view: EditorView): ToolbarTarget | null {
  if (!view.hasFocus || view.composing) return null;
  const { state } = view;
  if (!eligible.has(state)) eligible.set(state, ordinaryText(state));
  if (!eligible.get(state)) return null;
  return { view, node: view.contentDOM, widget: view.contentDOM, text: state.selection.main };
}

export function textCommands(target: ToolbarTarget, t: Translation, open: (prompt: ToolbarPrompt) => void,
  invalid: () => void): ToolbarCommands {
  const { view } = target;
  const { state } = view;
  const range = target.text!;
  const { from, to, empty } = range;
  const link = selectedLink(state);
  const valid = () => view.dom.isConnected && view.state.doc === state.doc && view.state.selection.main.eq(range);
  const command = (apply: () => void) => () => {
    if (!valid()) return;
    apply();
    view.focus();
  };
  const line = state.doc.lineAt(from);
  const kind = paragraphType(line.text);
  const standalone = state.facet(standaloneMarkdown);
  const primary: ToolbarCommands["primary"] = [];
  const secondary: ToolbarCommands["secondary"] = [];
  if (!empty) {
    primary.push({ commandId: "paragraph", label: t["format.paragraph"],
      children: paragraphOptions(t, standalone).map(option => ({ ...option, checked: option.kind === kind,
        onClick: command(() => changeParagraph(view, option.kind)) })) });
    if (line.to >= to) {
      inline.forEach(([name, Icon], index) => {
        if (standalone && (name === "math" || name === "highlight")) return;
        const marker = markers[index];
        primary.push({ label: t[`format.${name}`], icon: <Icon size={16} />, checked: wrapped(state, range, marker),
          onClick: command(() => wrapInMarkers(marker)(view)) });
      });
    }
  }
  if (line.to >= to && (link || !/[\[\]]/.test(state.sliceDoc(from, to)))) {
    primary.push({ label: t["format.link"], icon: <Link2 size={16} />, checked: !!link, onClick: () => {
      if (!valid()) return;
      open({ title: t["format.link"], value: link?.url ?? "", write: value => {
        if (!valid()) return;
        if (value === link?.url) return;
        const url = link && /^(?:\.{1,2}\/|#)/.test(value) ? value : normalizeTargetUrl(value);
        if (!url) { invalid(); return false; }
        const address = "<" + url.replace(/[<>\s]/g, c => encodeURIComponent(c)) + ">";
        if (link) {
          view.dispatch({ changes: { from: link.urlFrom, to: link.urlTo, insert: address }, annotations: isolateHistory.of("full"), userEvent: "input.format" });
        } else {
          replaceText(view, from, to, "[" + state.sliceDoc(from, to) + "](" + address + ")", 1, to - from + 1);
        }
      } });
    } });
  }
  if (link) {
    secondary.push({ label: t["format.unlink"], icon: <Link2Off size={16} />,
      onClick: command(() => replaceText(view, link.from, link.to, link.label, 0, link.label.length)) },
    { label: t["menu.editSource"], icon: <CodeXml size={16} />, onClick: command(() =>
      view.dispatch({ selection: { anchor: link.urlFrom, head: link.urlTo } })) });
  }
  if (!empty) secondary.push({ label: t["format.clear"], icon: <RemoveFormatting size={16} />,
    onClick: command(() => clearFormatting(view)) });
  return { primary, secondary };
}
