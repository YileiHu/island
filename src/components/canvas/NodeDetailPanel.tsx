import { type Ref, useEffect, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  AtSign,
  Bold,
  Image,
  StickyNote,
} from "lucide-react";
import { useT } from "../../i18n";
import { parseObjectUri } from "../../lib/objectLinks";
import { objectKindIcon, objectKindLabel } from "../../lib/objects";
import type { CanvasNode, CanvasTextAlign, CanvasVerticalAlign } from "../../lib/canvas/model";
import CanvasDetailPanel, { CanvasColorField } from "./CanvasDetailPanel";
import SegmentedToggle from "../SegmentedToggle";
import Button from "../Button";
import { Textarea } from "../Input";

const FONT_SIZE_OPTIONS = [12, 14, 18, 24] as const;

interface Props {
  node: CanvasNode;
  notesRef: Ref<HTMLTextAreaElement>;
  onChangeText: (text: string) => void;
  onPreviewText: (node: CanvasNode, text: string) => void;
  onEndPreview: () => void;
  onChangeNotes: (notes: string) => void;
  onChangeColor: (color: string) => void;
  onChangeAlign: (align: CanvasTextAlign) => void;
  onChangeVAlign: (valign: CanvasVerticalAlign) => void;
  onChangeFontSize: (size: number) => void;
  onChangeBold: (bold: boolean) => void;
  onClose: () => void;
}

export default function NodeDetailPanel({
  node,
  notesRef,
  onChangeText,
  onPreviewText,
  onEndPreview,
  onChangeNotes,
  onChangeColor,
  onChangeAlign,
  onChangeVAlign,
  onChangeFontSize,
  onChangeBold,
  onClose,
}: Props) {
  const { t } = useT();
  const ref = node.kind === "object" ? parseObjectUri(node.target.uri) : null;
  const typeInfo = node.kind === "text" ? { icon: StickyNote, typeLabel: t["canvas.text"] }
    : node.kind === "image" ? { icon: Image, typeLabel: t["insert.image"] }
    : ref ? { icon: objectKindIcon(ref.kind), typeLabel: objectKindLabel(t, ref.kind) }
    : { icon: AtSign, typeLabel: t["object.group"] };
  const content = node.kind === "text" ? node.text : node.caption;
  const textLabel = node.kind === "text" ? t["canvas.text"] : t["embed.caption"];
  const [text, setText] = useState(content);
  const [notes, setNotes] = useState(node.notes);

  useEffect(() => {
    setText(content);
  }, [content]);

  useEffect(() => {
    setNotes(node.notes);
  }, [node.notes]);

  const commitText = () => {
    onEndPreview();
    const next = text.trim();
    if (next !== content) onChangeText(next);
  };
  const commitNotes = () => {
    if (notes !== node.notes) onChangeNotes(notes);
  };

  return (
    <CanvasDetailPanel {...typeInfo} title={t["canvas.nodeDetail"]} onClose={onClose}>
      <div>
        <label className="field-label">{textLabel}</label>
        <Textarea
          aria-label={textLabel}
          value={text}
          rows={3}
          spellCheck={false}
          placeholder={node.kind === "text" ? t["canvas.textPlaceholder"] : ""}
          onChange={(event) => {
            setText(event.target.value);
            onPreviewText(node, event.target.value);
          }}
          onBlur={commitText}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
          className="w-full resize-none"
        />
      </div>

      {node.kind === "text" && <div>
        <label className="field-label">{t["canvas.textStyle"]}</label>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid grid-cols-3 justify-items-center [&>button]:max-w-full">
            <Button
              variant="ghost"
              size="icon-sm"
              active={node.align === "left"}
              onClick={() => onChangeAlign("left")}
              title={t["canvas.alignLeft"]}
            >
              <AlignLeft size={15} />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              active={node.align === "center"}
              onClick={() => onChangeAlign("center")}
              title={t["canvas.alignCenterX"]}
            >
              <AlignCenter size={15} />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              active={node.align === "right"}
              onClick={() => onChangeAlign("right")}
              title={t["canvas.alignRight"]}
            >
              <AlignRight size={15} />
            </Button>
          </div>
          <div className="grid grid-cols-3 justify-items-center [&>button]:max-w-full">
            <Button
              variant="ghost"
              size="icon-sm"
              active={node.valign === "top"}
              onClick={() => onChangeVAlign("top")}
              title={t["canvas.alignTop"]}
            >
              <AlignVerticalJustifyStart size={15} />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              active={node.valign === "middle"}
              onClick={() => onChangeVAlign("middle")}
              title={t["canvas.alignCenterY"]}
            >
              <AlignVerticalJustifyCenter size={15} />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              active={node.valign === "bottom"}
              onClick={() => onChangeVAlign("bottom")}
              title={t["canvas.alignBottom"]}
            >
              <AlignVerticalJustifyEnd size={15} />
            </Button>
          </div>
        </div>
        <div className="mt-1.5 flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon-sm"
            active={node.bold}
            onClick={() => onChangeBold(!node.bold)}
            title={t["canvas.bold"]}
          >
            <Bold size={15} />
          </Button>
          <SegmentedToggle
            value={String(node.fontSize)}
            onChange={(size) => onChangeFontSize(Number(size))}
            className="min-w-0 flex-1 [&>button]:px-0"
            options={FONT_SIZE_OPTIONS.map((size) => ({
              value: String(size),
              label: String(size),
              title: `${t["canvas.fontSize"]} ${size}px`,
            }))}
          />
        </div>
      </div>}

      <CanvasColorField value={node.color} onChange={onChangeColor} />

      <div>
        <label className="field-label">{t["canvas.notes"]}</label>
        <Textarea
          ref={notesRef}
          aria-label={t["canvas.notes"]}
          value={notes}
          rows={4}
          spellCheck={false}
          placeholder={t["canvas.notesPlaceholder"]}
          onChange={(event) => setNotes(event.target.value)}
          onBlur={commitNotes}
          className="w-full resize-none"
        />
      </div>
    </CanvasDetailPanel>
  );
}
