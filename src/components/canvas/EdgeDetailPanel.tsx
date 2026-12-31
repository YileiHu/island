import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeftRight, RotateCcw, Route, Spline } from "lucide-react";
import { useT } from "../../i18n";
import {
  DEFAULT_ARC,
  isStep,
  EDGE_WIDTHS,
  EDGE_PATHS,
  EDGE_ENDS,
  type EdgeEnd,
  LINE_STYLES,
  type CanvasEdge,
  type CanvasLineStyle,
} from "../../lib/canvas/model";
import CanvasDetailPanel, { CanvasColorField } from "./CanvasDetailPanel";
import { dashPattern, endShape } from "../../lib/canvas/edgeGeometry";
import type { CanvasEdgePatch } from "../../lib/canvas/graph";
import SelectButton from "../SelectButton";
import Button from "../Button";
import Input from "../Input";
import { Slider } from "../Slider";

export const EDGE_WIDTH_LABEL_KEYS: Record<
  number,
  "canvas.widthThin" | "canvas.widthMedium" | "canvas.widthThick"
> = {
  1.5: "canvas.widthThin",
  2.5: "canvas.widthMedium",
  4: "canvas.widthThick",
};

export const LINE_STYLE_KEYS = {
  solid: "canvas.lineSolid",
  dashed: "canvas.lineDashed",
  dotted: "canvas.lineDotted",
  dashDot: "canvas.lineDashDot",
} as const;

const PATH_ICONS = {
  arc: "M2 14 Q14 -7 26 14",
  straight: "M2 3 L26 15",
  step: "M2 3 H14 V15 H26",
  rounded: "M2 3 H9 Q14 3 14 8 V10 Q14 15 19 15 H26",
  bezier: "M2 3 C20 3 8 15 26 15",
};

function EndPreview({ kind, start }: { kind: EdgeEnd; start: boolean }) {
  const shape = endShape(kind, 1.5);
  return (
    <svg width="24" height="16" aria-hidden>
      <g transform={start ? "translate(2 8)" : "translate(22 8) scale(-1 1)"}>
        <path d={`M ${shape.setback} 0 H20`} stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" />
        {shape.d && <path d={shape.d} fill={shape.open ? "none" : "currentColor"}
          stroke={shape.open ? "currentColor" : "none"} strokeWidth={shape.outline} strokeLinejoin="round" strokeLinecap="round" />}
      </g>
    </svg>
  );
}

function EdgeOptions<T extends string | number>({ label, options, value, onChange, actions }: {
  label: string;
  actions?: ReactNode;
  options: { value: T; title: string; preview: ReactNode }[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div role="group" aria-label={label}>
      <div className="mb-1.5 flex min-h-6 items-center gap-1">
        <span className="mr-auto text-caption font-medium text-tertiary">{label}</span>
        {actions}
      </div>
      <div className="grid grid-flow-col auto-cols-fr gap-1">
        {options.map((option) => (
          <Button
            key={option.value}
            variant="ghost"
            size="xs"
            className="h-8 min-w-0 !px-1"
            title={option.title}
            aria-label={option.title}
            active={value === option.value}
            aria-pressed={value === option.value}
            onClick={() => { if (value !== option.value) onChange(option.value); }}
          >
            {option.preview}
          </Button>
        ))}
      </div>
    </div>
  );
}

interface Props {
  edge: CanvasEdge;
  onPatch: (patch: CanvasEdgePatch) => void;
  onClose: () => void;
}

export default function EdgeDetailPanel({ edge, onPatch, onClose }: Props) {
  const { t } = useT();
  const [label, setLabel] = useState(edge.label);
  const stepped = isStep(edge.pathType);
  const avoiding = edge.avoidNodes && !edge.bends;

  useEffect(() => {
    setLabel(edge.label);
  }, [edge.id, edge.label]);

  const commitLabel = () => {
    const next = label.trim();
    if (next !== edge.label) onPatch({ label: next });
  };

  const preview = (width: number, style: CanvasLineStyle) => (
    <svg width="44" height="12" viewBox="0 0 44 12" className="min-w-0" aria-hidden>
      <line
        x1="4" x2="40" y1="6" y2="6"
        stroke="currentColor"
        strokeWidth={width}
        strokeLinecap="round"
        strokeDasharray={dashPattern(style, width)}
      />
    </svg>
  );

  return (
    <CanvasDetailPanel icon={Spline} title={t["canvas.edgeDetail"]} onClose={onClose}>
      <Input
        aria-label={t["canvas.edgeLabel"]}
        value={label}
        spellCheck={false}
        placeholder={t["canvas.edgeLabelPlaceholder"]}
        onChange={(event) => setLabel(event.target.value)}
        onBlur={commitLabel}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
        className="w-full"
      />

      <div>
        <EdgeOptions
          label={t["canvas.pathShort"]}
          actions={<>
            {stepped && edge.bends && (
              <span className="text-caption text-muted">{t["canvas.manualRoute"]}</span>
            )}
            {stepped && (
              <Button variant="ghost" size="icon-xs" title={t["canvas.avoidNodes"]}
                active={avoiding} aria-pressed={avoiding}
                onClick={() => onPatch({ avoidNodes: !avoiding, bends: undefined })}>
                <Route size={15} />
              </Button>
            )}
            {(edge.pathType === "arc" || (stepped && edge.bends)) && (
              <Button variant="ghost" size="icon-xs" title={t["canvas.resetRoute"]}
                onClick={() => onPatch(edge.pathType === "arc" ? { arc: DEFAULT_ARC } : { bends: undefined })}>
                <RotateCcw size={15} />
              </Button>
            )}
          </>}
          value={edge.pathType}
          options={EDGE_PATHS.map((value) => ({
            value, title: t[`canvas.edge.${value}`],
            preview: <svg width="28" height="18" viewBox="0 0 28 18" aria-hidden>
              <path d={PATH_ICONS[value]} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" />
            </svg>,
          }))}
          onChange={(pathType) => onPatch({ pathType })}
        />
        {edge.pathType === "arc" && (
          <div className="mt-2">
            <span className="text-control text-secondary">{t["canvas.arcHeight"]}</span>
            <Slider className="w-full" ariaLabel={t["canvas.arcHeight"]} value={Math.round(edge.arc * 100)}
              min={-100} max={100} step={1} format={(value) => `${value}%`} onChange={(value) => onPatch({ arc: value / 100 })} />
          </div>
        )}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5">
        {(["sourceEnd", "targetEnd"] as const).map((key) => (
          <div key={key} className="contents">
            <span className={`row-start-1 text-caption font-medium text-tertiary ${key === "sourceEnd" ? "col-start-1" : "col-start-3"}`}>
              {t[`canvas.${key}`]}
            </span>
            <SelectButton
              className="row-start-2 min-w-0"
              iconOnly
              keyboard
              align={key === "sourceEnd" ? "left" : "right"}
              ariaLabel={t[`canvas.${key}`]}
              value={edge[key]}
              options={EDGE_ENDS.map((value) => ({
                value, label: t[`canvas.edge.${value}`],
                icon: <EndPreview kind={value} start={key === "sourceEnd"} />,
              }))}
              onChange={(value) => onPatch({ [key]: value })}
            />
          </div>
        ))}
        <Button
          className="col-start-2 row-start-2"
          variant="ghost"
          size="icon-xs"
          title={t["canvas.swapEnds"]}
          disabled={edge.sourceEnd === edge.targetEnd}
          onClick={() => onPatch({ sourceEnd: edge.targetEnd, targetEnd: edge.sourceEnd })}
        >
          <ArrowLeftRight size={15} />
        </Button>
      </div>

      <EdgeOptions
        label={t["canvas.widthShort"]}
        value={edge.strokeWidth}
        options={EDGE_WIDTHS.map((width) => ({
          value: width,
          title: `${t[EDGE_WIDTH_LABEL_KEYS[width]]} · ${width}px`,
          preview: <>
            {preview(width, "solid")}
            <span className="shrink-0">{t[EDGE_WIDTH_LABEL_KEYS[width]]}</span>
          </>,
        }))}
        onChange={(strokeWidth) => onPatch({ strokeWidth })}
      />
      <EdgeOptions
        label={t["canvas.styleShort"]}
        value={edge.lineStyle}
        options={LINE_STYLES.map((style) => ({
          value: style,
          title: t[LINE_STYLE_KEYS[style]],
          preview: preview(edge.strokeWidth, style),
        }))}
        onChange={(lineStyle) => onPatch({ lineStyle })}
      />
      <CanvasColorField value={edge.color ?? ""} onChange={(color) => onPatch({ color })} />
    </CanvasDetailPanel>
  );
}
