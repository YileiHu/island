import { useMarkdownObjects } from "../lib/useMarkdownObjects";
import ObjectReferences from "./ObjectReferences";
import { useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import { EditorState, Transaction, type Text } from "@codemirror/state";
import { EditorView, placeholder } from "@codemirror/view";
import { Plus } from "lucide-react";
import { useT } from "../i18n";
import { useSettings } from "../lib/settings";
import { useToast } from "../lib/toast";
import { insertSelectionEnd, useMarkdownEditing } from "../lib/useMarkdownEditing";
import { renderInlineStandaloneMarkdown } from "../lib/standaloneMarkdown";
import { useTheme } from "../theme/ThemeProvider";
import Button from "./Button";
import InsertModal from "./editor/InsertModal";
import { SlashInsertMenu, useBlockToolbar } from "./editor/BlockToolbar";
import { useSlashInsert } from "./editor/slashInsert";
import { commitActiveBlock } from "./editor/blockSession";
import { focusMarkdownField } from "./editor/blockActions";
import type { MarkdownPoint } from "../lib/markdownCaret";
import { standaloneMarkdown } from "./editor/blockState";
import { buildExtensions } from "./editor/cmExtensions";
import { embedLabelsFor } from "./embeds/EmbedCard";
import { markdownFieldBindings } from "./editor/containers/bind";
import { applyInsertContent, type InsertContent, type InsertDialogKind, type InsertKind } from "./editor/insertContent";

export interface MarkdownEditorHandle {
  readonly view: EditorView | null;
  read(): string;
  /** Opens the shared insert dialog at the current selection. */
  openInsert(): void;
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  onDraftInput?: () => void;
  ref?: Ref<MarkdownEditorHandle>;
  label?: string;
  hint?: string;
  placeholderText?: string;
  className?: string;
  autoFocus?: boolean;
  initialPoint?: MarkdownPoint;
  onSave?: (value: string, saveDocument: boolean) => void;
  onCancel?: () => void;
  allowObjects?: boolean;
  /** Hide the built-in header insert button; callers can open it via the handle. */
  showInsert?: boolean;
}

export default function MarkdownEditorField(props: Props) {
  const { t } = useT();
  const { get } = useSettings();
  const { resolvedMode } = useTheme();
  const objects = useMarkdownObjects(!!props.allowObjects);
  const showToast = useToast();
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const [insertion, setInsertion] = useState<{
    doc: Text; pos: number; replaceTo?: number; kind?: InsertDialogKind;
  }>();
  const slash = useSlashInsert(!insertion && !objects.quick, objects.enabled);
  const toolbar = useBlockToolbar(hostRef, !insertion && !objects.quick && !slash.options.length);
  const latest = useRef(props);
  latest.current = props;
  const read = () => {
    const view = viewRef.current;
    if (!view) return latest.current.value;
    commitActiveBlock(view, false, true);
    return view.state.doc.toString();
  };
  const insertAt = (view: EditorView, kind?: InsertKind, pos?: number, replaceTo?: number) => {
    if (view !== viewRef.current || kind === "image" || kind === "math" || kind === "callout") return;
    if (pos != null) view.dispatch({ selection: { anchor: pos, head: replaceTo ?? pos } });
    commitActiveBlock(view, false, true);
    view.focus();
    setInsertion({ doc: view.state.doc, pos: replaceTo == null ? insertSelectionEnd(view) : view.state.selection.main.from,
      replaceTo, kind });
  };
  const openInsert = () => { if (viewRef.current) insertAt(viewRef.current); };
  const chooseSlash = (index: number) => slash.choose(index, insertAt);
  const editing = useMarkdownEditing(viewRef, objects.enabled, insertAt);
  useImperativeHandle(props.ref, () => ({ get view() { return viewRef.current; }, read, openInsert }));

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const options = latest.current;
    const initialValue = options.value.replace(/\r\n?/g, "\n");
    const save = (saveDocument: boolean) => queueMicrotask(() => {
      if (viewRef.current) latest.current.onSave?.(read(), saveDocument);
    });
    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: initialValue,
        selection: options.autoFocus ? { anchor: Math.min(options.initialPoint?.offset ?? initialValue.length, initialValue.length) } : undefined,
        extensions: [
          markdownFieldBindings(options.label ?? options.placeholderText ?? t["editor.edit"], () => {
            if (!latest.current.onSave) return false;
            save(false);
            return true;
          }, () => {
            if (!latest.current.onCancel) return false;
            queueMicrotask(() => viewRef.current && latest.current.onCancel?.());
            return true;
          }),
          options.placeholderText ? placeholder(options.placeholderText) : [],
          EditorView.updateListener.of((update) => {
            if (update.docChanged && update.transactions.some((transaction) => !transaction.annotation(Transaction.remote))) {
              latest.current.onChange(update.state.doc.toString());
            }
          }),
          EditorView.updateListener.of(slash.update),
          standaloneMarkdown.of(true),
          ...buildExtensions({
            assetCtx: { vaultPath: "", noteDir: "" },
            ...objects.hooks,
            onOpenLink: (url) => {
              if (/^island:/i.test(url)) objects.follow(url);
              else if (/^(https?:|mailto:)/i.test(url)) void window.desktop.openUrl(url);
            },
            renderInline: renderInlineStandaloneMarkdown,
            embedLabels: () => embedLabelsFor(t),
            blockLabels: () => ({ codeLines: (count) => t["blockCode.lines"].replace("{count}", String(count)), tableLabels: t }),
            onSave: () => save(true),
          }, {
            dark: resolvedMode === "dark", indentWidth: get("indent_width"), lineWrapping: get("line_wrapping"),
          }),
        ],
      }),
    });
    viewRef.current = view;
    if (options.autoFocus) focusMarkdownField(view, options.initialPoint);
    return () => {
      viewRef.current = null;
      view.destroy();
    };
  }, []);

  useLayoutEffect(() => {
    const view = viewRef.current;
    const value = props.value.replace(/\r\n?/g, "\n");
    if (!view || view.state.doc.toString() === value) return;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: value },
      annotations: [Transaction.remote.of(true), Transaction.addToHistory.of(false)],
    });
  }, [props.value]);

  const insert = (item: InsertContent) => {
    const view = viewRef.current;
    if (!view || !insertion || view.state.doc !== insertion.doc) {
      showToast(t["insert.positionUnavailable"], "error");
      return;
    }
    if (item.kind !== "object" && item.kind !== "code" && item.kind !== "table" && item.kind !== "link") return;
    applyInsertContent(view, insertion.pos, item, false, insertion.replaceTo);
  };

  return (
    <>
      {(props.showInsert !== false || props.label) && (
        <div className="mb-1 flex items-center justify-between gap-2">
          {props.label && <span className="text-caption text-muted">{props.label}</span>}
          {props.showInsert !== false && (
            <Button variant="ghost" size="xs" className="ml-auto" onMouseDown={(event) => event.preventDefault()}
              onClick={openInsert}><Plus size={14} />{t["insert.title"]}</Button>
          )}
        </div>
      )}
      <div ref={hostRef} className={`field-inset rounded-control border px-3 py-2 ${props.className ?? ""}`}
        onInputCapture={(event) => {
          if (event.target instanceof HTMLTextAreaElement && event.target.hasAttribute("data-subeditor")) props.onDraftInput?.();
        }}
        {...editing}
        {...slash.bindings(chooseSlash)} />
      <SlashInsertMenu slash={slash} choose={chooseSlash} />
      {toolbar.floating}
      {toolbar.dialog}
      {props.hint && <p className="mt-1 text-caption text-faint">{props.hint}</p>}
      {objects.quick && <InsertModal {...objects.quick} />}
      {objects.enabled && <ObjectReferences root={hostRef} editor={viewRef} />}
      {insertion && <InsertModal allowObjects={objects.enabled} initialKind={insertion.kind}
        onInsert={insert} onClose={() => setInsertion(undefined)} />}
    </>
  );
}
