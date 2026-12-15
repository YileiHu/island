import { useEffect, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  Bold,
  ExternalLink,
  StickyNote,
  Link2,
  RefreshCw,
  Unlink,
} from "lucide-react";
import { useT } from "../../i18n";
import type { CanvasNode, CanvasTextAlign, CanvasVerticalAlign } from "../../lib/canvas/model";
import { targetTitle } from "../../lib/canvas/targets";
import CanvasDetailPanel, { CanvasColorField } from "./CanvasDetailPanel";
import TargetIcon from "./TargetIcon";
import SegmentedToggle from "../SegmentedToggle";
import Button from "../Button";
import { Textarea } from "../Input";

const FONT_SIZE_OPTIONS = [12, 14, 18, 24] as const;

interface Props {
  node: CanvasNode;
  onChangeText: (text: string) => void;
  onChangeNotes: (notes: string) => void;
  onChangeColor: (color: string) => void;
  onChangeAlign: (align: CanvasTextAlign) => void;
  onChangeVAlign: (valign: CanvasVerticalAlign) => void;
  onChangeFontSize: (size: number) => void;
  onChangeBold: (bold: boolean) => void;
  onChangeTarget: () => void;
  onOpenTarget: () => void;
  onUnlinkTarget: () => void;
  onClose: () => void;
}

export default function NodeDetailPanel({
  node,
  onChangeText,
  onChangeNotes,
  onChangeColor,
  onChangeAlign,
  onChangeVAlign,
  onChangeFontSize,
  onChangeBold,
  onChangeTarget,
  onOpenTarget,
  onUnlinkTarget,
  onClose,
}: Props) {
  const { t } = useT();
  const [text, setText] = useState(node.text);
  const [notes, setNotes] = useState(node.notes);

  useEffect(() => {
    setText(node.text);
  }, [node.text]);

  useEffect(() => {
    setNotes(node.notes);
  }, [node.notes]);

  const commitText = () => {
    const next = text.trim();
    if (next !== node.text) onChangeText(next);
  };
  const commitNotes = () => {
    if (notes !== node.notes) onChangeNotes(notes);
  };

  return (
    <CanvasDetailPanel icon={StickyNote} title={t["canvas.nodeDetail"]} onClose={onClose}>
      <div>
        <label className="field-label">{t["canvas.text"]}</label>
        <Textarea
          value={text}
          rows={3}
          spellCheck={false}
          placeholder={t["canvas.textPlaceholder"]}
          onChange={(event) => setText(event.target.value)}
          onBlur={commitText}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
          className="w-full resize-none"
        />
      </div>

      <div>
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
      </div>

      <CanvasColorField value={node.color} onChange={onChangeColor} />

      <div>
        <div className="mb-1.5 flex min-h-6 items-center gap-1">
          <span className="flex-1 text-caption font-medium text-tertiary">{t["canvas.target"]}</span>
          {node.target && (
            <>
              <Button
                variant="ghost"
                size="icon-xs"
                title={t["canvas.changeTarget"]}
                aria-label={t["canvas.changeTarget"]}
                onClick={onChangeTarget}
              >
                <RefreshCw size={13} />
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                title={t["canvas.unlinkTarget"]}
                aria-label={t["canvas.unlinkTarget"]}
                onClick={onUnlinkTarget}
              >
                <Unlink size={13} />
              </Button>
            </>
          )}
        </div>
        {node.target ? (
          <Button
            variant="secondary"
            size="xs"
            className="min-h-9 w-full !gap-2 text-left"
            title={targetTitle(node.target)}
            aria-label={t["canvas.openTarget"] + " " + targetTitle(node.target)}
            onClick={onOpenTarget}
          >
            <TargetIcon node={node} size={15} className="text-accent" />
            <span className="line-clamp-2 min-w-0 flex-1 break-all">{targetTitle(node.target)}</span>
            <ExternalLink size={13} className="shrink-0 text-muted" />
          </Button>
        ) : (
          <Button
            variant="secondary"
            size="xs"
            className="min-h-9 w-full border-dashed !gap-2"
            onClick={onChangeTarget}
          >
            <Link2 size={15} />
            {t["canvas.linkTarget"]}
          </Button>
        )}
      </div>

      <div>
        <label className="field-label">{t["canvas.notes"]}</label>
        <Textarea
          value={notes}
          rows={4}
          spellCheck={false}
          placeholder={t["canvas.notesPlaceholder"]}
          onChange={(event) => setNotes(event.target.value)}
          onBlur={commitNotes}
          className="w-full resize-none text-caption"
        />
      </div>
    </CanvasDetailPanel>
  );
}
