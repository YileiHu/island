import { useEffect, useState } from "react";
import { Spline } from "lucide-react";
import { useT } from "../../i18n";
import {
  EDGE_WIDTHS,
  LINE_STYLES,
  type CanvasEdge,
  type CanvasLineStyle,
} from "../../lib/canvas/model";
import CanvasDetailPanel, { CanvasColorField } from "./CanvasDetailPanel";
import Button from "../Button";
import Input from "../Input";

export const EDGE_WIDTH_LABEL_KEYS: Record<
  number,
  "canvas.widthThin" | "canvas.widthMedium" | "canvas.widthThick"
> = {
  1.5: "canvas.widthThin",
  2.5: "canvas.widthMedium",
  4: "canvas.widthThick",
};

const LINE_STYLE_KEYS: Record<CanvasLineStyle, "canvas.lineSolid" | "canvas.lineDashed"> = {
  solid: "canvas.lineSolid",
  dashed: "canvas.lineDashed",
};

interface Props {
  edge: CanvasEdge;
  onChangeLabel: (label: string) => void;
  onChangeColor: (color: string) => void;
  onChangeWidth: (width: number) => void;
  onChangeLineStyle: (style: CanvasLineStyle) => void;
  onClose: () => void;
}

export default function EdgeDetailPanel({
  edge,
  onChangeLabel,
  onChangeColor,
  onChangeWidth,
  onChangeLineStyle,
  onClose,
}: Props) {
  const { t } = useT();
  const [label, setLabel] = useState(edge.label);

  useEffect(() => {
    setLabel(edge.label);
  }, [edge.id, edge.label]);

  const commitLabel = () => {
    const next = label.trim();
    if (next !== edge.label) onChangeLabel(next);
  };

  const preview = (width: number, style: CanvasLineStyle) => (
    <svg width="24" height="8" className="min-w-0" aria-hidden>
      <line
        x1="2" x2="90%" y1="4" y2="4"
        stroke={edge.color || "rgb(var(--c-muted))"}
        strokeWidth={width}
        strokeLinecap="round"
        strokeDasharray={style === "dashed" ? "5 5" : undefined}
      />
    </svg>
  );

  return (
    <CanvasDetailPanel icon={Spline} title={t["canvas.edgeDetail"]} onClose={onClose}>
      <div>
        <label className="field-label">{t["canvas.edgeLabel"]}</label>
        <Input
          value={label}
          spellCheck={false}
          placeholder={t["canvas.edgeLabelPlaceholder"]}
          onChange={(event) => setLabel(event.target.value)}
          onBlur={commitLabel}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
          className="w-full"
        />
      </div>

      <CanvasColorField value={edge.color ?? ""} onChange={onChangeColor} />

      <div>
        <label className="field-label">{t["canvas.strokeWidth"]}</label>
        <div className="grid grid-cols-3 gap-1">
          {EDGE_WIDTHS.map((width) => (
            <Button
              key={width}
              variant="ghost"
              size="xs"
              className="min-w-0 !px-1"
              active={edge.strokeWidth === width}
              onClick={() => onChangeWidth(width)}
              title={`${width}px`}
            >
              {preview(width, "solid")}
              <span className="truncate">{t[EDGE_WIDTH_LABEL_KEYS[width]]}</span>
            </Button>
          ))}
        </div>
      </div>

      <div>
        <label className="field-label">{t["canvas.lineStyle"]}</label>
        <div className="grid grid-cols-2 gap-1">
          {LINE_STYLES.map((style) => (
            <Button
              key={style}
              variant="ghost"
              size="xs"
              className="min-w-0 !px-1"
              active={edge.lineStyle === style}
              onClick={() => onChangeLineStyle(style)}
            >
              {preview(edge.strokeWidth, style)}
              <span className="truncate">{t[LINE_STYLE_KEYS[style]]}</span>
            </Button>
          ))}
        </div>
      </div>
    </CanvasDetailPanel>
  );
}
