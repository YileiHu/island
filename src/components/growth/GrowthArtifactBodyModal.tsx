import { lazy, Suspense, useRef, useState } from "react";
import { FileText, Plus } from "lucide-react";
import { useT } from "../../i18n";
import Button from "../Button";
import ConfirmDialog from "../ConfirmDialog";
import Modal from "../Modal";
import type { MarkdownEditorHandle } from "../MarkdownEditorField";
import { Skeleton } from "../Skeleton";

const MarkdownEditorField = lazy(() => import("../MarkdownEditorField"));

interface Props {
  /** Current description from the artifact form; edits stay local until 完成. */
  value: string;
  onCommit: (value: string) => void;
  onClose: () => void;
}

/** Full-size description editor so the artifact form can keep a compact field. */
export default function GrowthArtifactBodyModal({ value, onCommit, onClose }: Props) {
  const { t } = useT();
  const [draft, setDraft] = useState(value);
  const [discard, setDiscard] = useState(false);
  const bodyFocusRef = useRef<HTMLElement | null>(null);
  const editor = useRef<MarkdownEditorHandle>(null);

  const close = () => {
    if (draft !== value) setDiscard(true);
    else onClose();
  };
  const commit = (next: string) => {
    onCommit(next);
    onClose();
  };

  return (
    <>
      <Modal open size="lg" icon={FileText} title={t["growth.artifactBody"]}
        closeOnBackdrop={false} initialFocusRef={bodyFocusRef} scrollFade={false} onClose={close}
        footer={
          <>
            <Button variant="ghost" size="sm" className="mr-auto"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => editor.current?.openInsert()}>
              <Plus size={14} />{t["insert.title"]}
            </Button>
            <Button variant="secondary" size="sm" onClick={close}>{t["growth.cancel"]}</Button>
            <Button variant="primary" size="sm" onClick={() => commit(draft)}>
              {t["growth.artifactBodyDone"]}
            </Button>
          </>
        }
      >
        <Suspense fallback={<Skeleton className="h-80" />}>
          <MarkdownEditorField allowObjects ref={editor} autoFocus focusRef={bodyFocusRef} value={draft}
            className="h-80 overflow-y-auto" showInsert={false}
            placeholderText={t["growth.artifactBodyPlaceholder"]} hint={t["growth.markdownHint"]}
            onChange={setDraft} onSave={(next) => commit(next)} />
        </Suspense>
      </Modal>
      <ConfirmDialog open={discard} title={t["growth.cardEditorDiscardTitle"]}
        message={t["growth.artifactBodyDiscardMessage"]} variant="default"
        confirmLabel={t["growth.cardEditorDiscardConfirm"]}
        onConfirm={onClose} onClose={() => setDiscard(false)} />
    </>
  );
}
