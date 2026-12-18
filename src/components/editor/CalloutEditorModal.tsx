import { useRef, useState, type MouseEventHandler } from "react";
import type { EditorView } from "@codemirror/view";
import { MessageSquare, Plus } from "lucide-react";
import { useT } from "../../i18n";
import Button from "../Button";
import ConfirmDialog from "../ConfirmDialog";
import Input from "../Input";
import Modal from "../Modal";
import SelectButton from "../SelectButton";
import MarkdownEditorField, { type MarkdownEditorHandle } from "../MarkdownEditorField";
import { CALLOUT_DEFAULT_TITLES, CALLOUT_TYPES, countCallouts } from "./callouts";
import { calloutIcon } from "./calloutIcons";
import type { buildExtensions } from "./cmExtensions";

interface Props {
  title: string;
  type: string;
  body: string;
  allowObjects: boolean;
  extensions: (onSave: () => void) => ReturnType<typeof buildExtensions>;
  onContextMenu: MouseEventHandler<HTMLDivElement>;
  onInsert: (view: EditorView) => void;
  onFinish: (type: string, title: string, body: string, save: boolean) => boolean;
  onClose: () => void;
}

export default function CalloutEditorModal(props: Props) {
  const { t } = useT();
  const [type, setType] = useState(props.type);
  const [title, setTitle] = useState(props.title);
  const [discard, setDiscard] = useState(false);
  const [nestedError, setNestedError] = useState(false);
  const [body, setBody] = useState(props.body);
  const bodyFocusRef = useRef<HTMLElement | null>(null);
  const editor = useRef<MarkdownEditorHandle>(null);
  const readBody = () => editor.current?.read() ?? body;

  const close = () => {
    if (readBody() !== props.body || title !== props.title || type !== props.type) setDiscard(true);
    else props.onClose();
  };
  const finish = (draft: string, save: boolean) => {
    if (countCallouts(draft) > countCallouts(props.body)) {
      setNestedError(true);
      editor.current?.view?.focus();
      return;
    }
    if (props.onFinish(type, title, draft, save)) props.onClose();
  };

  const options = [...new Set([props.type, ...CALLOUT_TYPES])].map((value) => {
    const Icon = calloutIcon(value);
    return { value, label: CALLOUT_DEFAULT_TITLES[value] ?? value, icon: <Icon size={14} /> };
  });
  return (
    <>
      <Modal open size="lg" icon={MessageSquare} title={t["blockCallout.edit"]}
        closeOnBackdrop={false} initialFocusRef={bodyFocusRef} onClose={close}
        footer={
          <>
            <Button variant="ghost" size="sm" className="mr-auto"
              onMouseDown={(event) => event.preventDefault()} onClick={() => {
                const view = editor.current?.view;
                if (view) props.onInsert(view);
              }}><Plus size={14} />{t["insert.title"]}</Button>
            {nestedError && <p className="self-center text-body text-danger" role="alert">{t["blockCallout.noNesting"]}</p>}
            <Button variant="secondary" size="sm" onClick={close}>{t["common.cancel"]}</Button>
            <Button variant="primary" size="sm" onClick={() => finish(readBody(), false)}>{t["blockCallout.done"]}</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)] items-center gap-2">
            <SelectButton value={type} options={options} ariaLabel={t["blockCallout.type"]}
              className="w-full" keyboard onChange={(next) => {
                if (title && title === CALLOUT_DEFAULT_TITLES[type]) setTitle(CALLOUT_DEFAULT_TITLES[next] ?? next);
                setType(next);
              }} />
            <Input value={title} onChange={(event) => setTitle(event.target.value)}
              aria-label={t["blockCallout.title"]} placeholder={CALLOUT_DEFAULT_TITLES[type]}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  editor.current?.view?.focus();
                }
              }}
              className="w-full min-w-0" />
          </div>
          <MarkdownEditorField allowObjects={props.allowObjects} ref={editor} focusRef={bodyFocusRef} value={body}
            onChange={(value) => { setBody(value); setNestedError(false); }}
            extensions={props.extensions} onContextMenu={props.onContextMenu} onSave={finish} />
        </div>
      </Modal>
      <ConfirmDialog open={discard} title={t["blockCallout.discard"]} message={t["blockCallout.discardMessage"]}
        variant="default" confirmLabel={t["blockCallout.discard"]} onConfirm={props.onClose}
        onClose={() => setDiscard(false)} />
    </>
  );
}
