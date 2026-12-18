import { useMarkdownObjects } from "../lib/useMarkdownObjects";
import ObjectReferences from "./ObjectReferences";
import { useImperativeHandle, useLayoutEffect, useRef, useState, type MouseEventHandler, type Ref, type RefObject } from "react";
import { EditorState, Prec, Transaction, type Text } from "@codemirror/state";
import { EditorView, keymap, placeholder } from "@codemirror/view";
import { Plus } from "lucide-react";
import { useT } from "../i18n";
import { useSettings } from "../lib/settings";
import { useToast } from "../lib/toast";
import { useContextMenu } from "../lib/useContextMenu";
import { renderInlineStandaloneMarkdown } from "../lib/standaloneMarkdown";
import { useTheme } from "../theme/ThemeProvider";
import Button from "./Button";
import InsertModal from "./editor/InsertModal";
import { blockAt } from "./editor/blockModel";
import { blockMenuItems } from "./editor/blockMenu";
import { commitActiveBlock } from "./editor/blockSession";
import { standaloneMarkdown } from "./editor/blockState";
import { buildExtensions } from "./editor/cmExtensions";
import { editorContextActions } from "./editor/editorContextActions";
import { applyInsertContent, type InsertContent } from "./editor/insertContent";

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
  focusRef?: RefObject<HTMLElement | null>;
  onSave?: (value: string, saveDocument: boolean) => void;
  onCancel?: () => void;
  /** Supply the owning note's extensions for a vault-backed field. */
  extensions?: (onSave: () => void) => ReturnType<typeof buildExtensions>;
  onContextMenu?: MouseEventHandler<HTMLDivElement>;
  /** Hide the built-in header insert button; callers can open it via the handle. */
  allowObjects?: boolean;
  showInsert?: boolean;
}

export default function MarkdownEditorField(props: Props) {
  const { t } = useT();
  const { get } = useSettings();
  const { resolvedMode } = useTheme();
  const objects = useMarkdownObjects(!!props.allowObjects);
  const showToast = useToast();
  const { onContextMenu } = useContextMenu();
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const [insertionDoc, setInsertionDoc] = useState<Text | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const read = () => {
    const view = viewRef.current;
    if (!view) return latest.current.value;
    commitActiveBlock(view, false, true);
    return view.state.doc.toString();
  };
  const openInsert = () => {
    const view = viewRef.current;
    if (!view) return;
    read();
    view.focus();
    setInsertionDoc(view.state.doc);
  };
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
        selection: options.autoFocus ? { anchor: initialValue.length } : undefined,
        extensions: [
          EditorView.editorAttributes.of({ class: "markdown-editor-field" }),
          EditorView.contentAttributes.of({ "aria-label": options.label ?? t["editor.edit"] }),
          options.placeholderText ? placeholder(options.placeholderText) : [],
          EditorView.updateListener.of((update) => {
            if (update.docChanged && update.transactions.some((transaction) => !transaction.annotation(Transaction.remote))) {
              latest.current.onChange(update.state.doc.toString());
            }
          }),
          Prec.low(keymap.of([
            { key: "Mod-Enter", run: () => {
              if (!latest.current.onSave) return false;
              save(false);
              return true;
            } },
            { key: "Escape", run: () => {
              if (!latest.current.onCancel) return false;
              queueMicrotask(() => viewRef.current && latest.current.onCancel?.());
              return true;
            } },
          ])),
          ...(options.extensions?.(() => save(true)) ?? [
            standaloneMarkdown.of(true),
            ...buildExtensions({
              assetCtx: { vaultPath: "", noteDir: "" },
              ...objects.hooks,
              onOpenLink: (url) => {
                if (/^island:/i.test(url)) objects.follow(url);
                else if (/^(https?:|mailto:)/i.test(url)) void window.desktop.openUrl(url);
              },
              renderInline: renderInlineStandaloneMarkdown,
              blockLabels: () => ({ codeLines: (count) => t["blockCode.lines"].replace("{count}", String(count)) }),
              onSave: () => save(true),
            }, {
              dark: resolvedMode === "dark", indentWidth: get("indent_width"), lineWrapping: get("line_wrapping"),
            }),
          ]),
        ],
      }),
    });
    viewRef.current = view;
    if (options.focusRef) options.focusRef.current = view.contentDOM;
    if (options.autoFocus) view.focus();
    return () => {
      viewRef.current = null;
      if (options.focusRef) options.focusRef.current = null;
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

  const handleContextMenu: MouseEventHandler<HTMLDivElement> = (event) => {
    const view = viewRef.current;
    if (!view) return;
    const target = event.target as HTMLElement;
    const widget = target.closest<HTMLElement>("[data-block-from]");
    const pos = widget && view.contentDOM.contains(widget)
      ? view.posAtDOM(widget, 0)
      : view.posAtCoords({ x: event.clientX, y: event.clientY }, false) ?? view.state.selection.main.head;
    const block = blockAt(view.state, pos);
    const field = target.closest<HTMLTextAreaElement>("textarea[data-subeditor]");
    const clipboard = editorContextActions(view, pos, field, t, () => showToast(t["menu.clipboardFailed"], "error"));
    if (!block) {
      onContextMenu(event, clipboard, { preserveFocus: true });
      return;
    }
    const menu = blockMenuItems(view, block, target, t, showToast);
    const items = field ? [...clipboard, { label: "", separator: true }, ...menu.items] : menu.items;
    onContextMenu(event, items, { onClose: menu.onClose, preserveFocus: true });
  };

  const insert = (item: InsertContent) => {
    const view = viewRef.current;
    if (!view || view.state.doc !== insertionDoc) {
      showToast(t["insert.positionUnavailable"], "error");
      return;
    }
    if (item.kind !== "object" && item.kind !== "code" && item.kind !== "table" && item.kind !== "link") return;
    applyInsertContent(view, view.state.selection.main.head, item, false);
  };

  return (
    <>
      {!props.extensions && (props.showInsert !== false || props.label) && (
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
        onContextMenu={props.onContextMenu ?? handleContextMenu} />
      {props.hint && <p className="mt-1 text-caption text-faint">{props.hint}</p>}
      {objects.quick && <InsertModal {...objects.quick} />}
      {objects.enabled && <ObjectReferences root={hostRef} editor={viewRef} />}
      {insertionDoc && <InsertModal allowObjects={objects.enabled} onInsert={insert} onClose={() => setInsertionDoc(null)} />}
    </>
  );
}
