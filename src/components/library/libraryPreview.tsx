import { documentAddress } from "../../lib/api";
import { useEffect, useRef, useState } from "react";
import { Position } from "@xyflow/react";
import { ImageIcon } from "lucide-react";
import { miniature } from "../CanvasMiniature";
import EdgeEnds from "../EdgeEnds";
import { whiteboardsRoot } from "../../lib/api";
import { vaultFileUrl } from "../../lib/assetUrl";
import { dashPattern, edgeGeometry } from "../../lib/canvas/edgeGeometry";
import type { CanvasNode, ParseResult } from "../../lib/canvas/model";
import { followPreviewLink } from "../../lib/objectPreviews";
import { excerptOf } from "../../lib/objectMarkdown";
import { objectKindIcon } from "../../lib/objects";
import { useObjectActions } from "../../lib/useObjectActions";
import { parseObjectUri } from "../../shared/objectUri";
import { schedulePreview } from "./previewQueue";

function NoteExcerpt({ uri }: { uri: string }) {
  const { relationScope, isDiaryRoot } = useObjectActions();
  const check = useRef(isDiaryRoot);
  check.current = isDiaryRoot;
  const [snippet, setSnippet] = useState<{ text: string; root: string; relationScope: string }>();
  useEffect(() => {
    const ref = parseObjectUri(uri);
    if (ref?.kind !== "note") return;
    return schedulePreview(async cancelled => {
      const file = await followPreviewLink(relationScope, ref);
      if (cancelled() || file?.kind !== "note" || check.current(file.root)) return;
      const note = await window.desktop.readNote(documentAddress(file.path));
      if (!cancelled() && !check.current(file.root)) {
        setSnippet({ text: excerptOf(note.content.slice(0, 8192)), root: file.root, relationScope });
      }
    });
  }, [uri, relationScope]);
  return snippet?.relationScope === relationScope && !isDiaryRoot(snippet.root)
    ? <div className="text-secondary">{snippet.text}</div> : null;
}

function anchor(n: CanvasNode, handle: string) {
  const x = n.x + n.width / 2, y = n.y + n.height / 2;
  switch (handle) {
    case "top": return { x, y: n.y, side: Position.Top };
    case "bottom": return { x, y: n.y + n.height, side: Position.Bottom };
    case "left": return { x: n.x, y, side: Position.Left };
    default: return { x: n.x + n.width, y, side: Position.Right };
  }
}

export function libraryPreview(result: ParseResult) {
  let excerpts = 0;
  let readable = false;
  const images = new Set(result.doc.nodes.slice(0, 100).filter(n => n.kind === "image")
    .sort((a, b) => b.width * b.height - a.width * a.height).slice(0, 4));
  const image = miniature(result, {
    edge(edge, a, b, unit) {
      const from = anchor(a, edge.sourceHandle), to = anchor(b, edge.targetHandle);
      const width = Math.max(unit * 0.95, edge.strokeWidth);
      const { path, ends, scale } = edgeGeometry(from, to, from.side, to.side, edge, width);
      const stroke = edge.color || "currentColor";
      return (
        <g key={edge.id} opacity={0.85}>
          <path d={path} stroke={stroke} strokeWidth={width * scale} strokeLinecap="round"
            strokeDasharray={dashPattern(edge.lineStyle, width)} fill="none" />
          <EdgeEnds ends={ends} stroke={stroke} preview />
        </g>
      );
    },
    card(n, unit) {
      const w = n.width / unit, h = n.height / unit;
      if (n.kind === "image") {
        if (Math.min(w, h) < 10) return null;
        const size = Math.min(w, h, 22) * unit * 0.7;
        return (
          <>
            <ImageIcon x={(n.width - size) / 2} y={(n.height - size) / 2} size={size} />
            {images.has(n) && Math.min(w, h) >= 18 && (
              <foreignObject width={n.width} height={n.height}>
                <img alt="" draggable={false} decoding="async" className="h-full w-full bg-surface object-contain"
                  src={vaultFileUrl(whiteboardsRoot, n.src, whiteboardsRoot)}
                  onError={event => { event.currentTarget.hidden = true; }} />
              </foreignObject>
            )}
          </>
        );
      }
      if (w < 24 || h < 10) return null;
      if (w >= 54 && h >= 13 && (n.kind === "text" ? n.text.slice(0, 600).trim() : n.target.title)) readable = true;
      const ref = n.kind === "object" && parseObjectUri(n.target.uri);
      const Icon = ref && objectKindIcon(ref.kind);
      const font = Math.min(h / 1.3, Math.max(9, (n.kind === "text" ? n.fontSize : 15) / unit));
      const single = h < font * 2.8;
      return (
        <foreignObject x={5 * unit} width={n.width - 6 * unit} height={n.height}>
          <div className="flex h-full flex-col overflow-hidden text-primary"
            style={{ fontSize: font * unit, lineHeight: 1.3, paddingInline: unit * 2, overflowWrap: "anywhere" }}>
            {n.kind === "text" ? (
              <div className={single ? "truncate" : "whitespace-pre-wrap"} style={{
                textAlign: n.align, fontWeight: n.bold ? 600 : 400,
                marginTop: n.valign === "top" ? 0 : "auto", marginBottom: n.valign === "bottom" ? 0 : "auto",
                maxHeight: "100%", overflow: "hidden",
              }}>{n.text.slice(0, 600).trim()}</div>
            ) : (
              <>
                <div className="my-auto flex shrink-0 items-center gap-[0.3em] font-semibold">
                  {Icon && <Icon className="shrink-0" size="1em" />}
                  <span className="truncate">{(n.target.title || n.caption).slice(0, 120)}</span>
                </div>
                {!single && w >= 62 && ref && ref.kind === "note" && excerpts++ < 2 &&
                  <NoteExcerpt key={n.target.uri} uri={n.target.uri} />}
              </>
            )}
          </div>
        </foreignObject>
      );
    },
  });

  // At overview scale, preserve a readable line without covering the drawing.
  if (!image || readable || !result.doc.nodes.length) return image;
  const candidates = result.doc.nodes.slice(0, 100).map(n => ({
    weight: n.kind === "text" ? n.fontSize * (n.bold ? 1.5 : 1) : 14,
    title: (n.kind === "text" ? n.text : n.kind === "object" ? n.target.title : n.caption)
      .slice(0, 80).trim().split("\n")[0].slice(0, 24),
  }));
  const titles = candidates.sort((a, b) => b.weight - a.weight).map(c => c.title).filter(Boolean);
  const summary = [...new Set(titles)].slice(0, 3).join(" · ");
  return summary ? (
    <span className="flex h-full w-full flex-col gap-1">
      <span className="block min-h-0 flex-1">{image}</span>
      <span className="shrink-0 truncate text-center text-caption font-medium text-primary">{summary}</span>
    </span>
  ) : image;
}
