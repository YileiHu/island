import { installReferences, mediaPreview, parseReference } from "../../lib/objectMarkdown";
import type { ViewerEntry } from "../GalleryViewer";
import { imagePlaceholder, supportsPreview } from "../../lib/noteImage";
import MarkdownIt from "markdown-it";
import type { MarkdownIt as MarkdownItType, StateCore, StateInline, Token } from "markdown-it";
import markPlugin from "markdown-it-mark";
import taskLists from "markdown-it-task-lists";
import { splitFrontmatter } from "../../shared/frontmatter";
import { katex } from "@mdit/plugin-katex";
import { FoldKeyCounter } from "./folds";
import { highlightCode } from "./codeHighlight";
import { formatNoteChanges } from "./noteFormat";
import { displayMathBounds } from "./mathDelimiters";
import { CALLOUT_DEFAULT_TITLES, CALLOUT_FAMILIES, CALLOUT_RE } from "./callouts";
import { imageSizeAttrs, parseImageAlt } from "./imageSize";
import { IMAGE_EXTS, assetSrc, vaultFileUrl, type AssetContext } from "./assetUrl";
import { installMarkdownTables } from "../../lib/markdownTable";
import { tableLayoutWidth } from "./tableLayout";
import { blockLayoutPayload, parseBlockPresentation, type BlockPresentation } from "./blockLayout";
import {
  clampImageSize,
  linkCardText,
  parseEmbedSpec,
  type EmbedSpec,
} from "../embeds/model";

export { IMAGE_EXTS, vaultFileUrl };
export type { AssetContext };
export { CALLOUT_FAMILIES } from "./callouts";

const TAG_RE = /^#([\p{L}\p{N}_/-]+)/u;

function isSourceLineBreak(token: Token): boolean {
  return token.type === "softbreak" || (token.type === "hardbreak" && token.markup !== "<br>");
}

function precedingBlanks(lines: string[], start: number, quoted = false): number {
  let before = start;
  while (before > 0 && (quoted ? /^ {0,3}>[ \t]*$/.test(lines[before - 1]) : !lines[before - 1].trim())) before--;
  return start - before;
}

// ---- Callout: "> [!type] Title" → styled div with a title bar ----

function transformCallouts(state: StateCore): void {
  const tokens = state.tokens;
  let lines: string[] | undefined;
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type !== "blockquote_open") continue;

    let depth = 1;
    let closeIdx = -1;
    for (let j = i + 1; j < tokens.length; j++) {
      if (tokens[j].type === "blockquote_open") depth++;
      else if (tokens[j].type === "blockquote_close" && --depth === 0) {
        closeIdx = j;
        break;
      }
    }
    if (closeIdx === -1) continue;

    const pOpen = tokens[i + 1];
    const inline = tokens[i + 2];
    const pClose = tokens[i + 3];
    if (!pOpen || pOpen.type !== "paragraph_open" || !inline || inline.type !== "inline" || !pClose || pClose.type !== "paragraph_close") continue;
    const firstChild = inline.children?.[0];
    if (!firstChild || firstChild.type !== "text") continue;

    const m = CALLOUT_RE.exec(firstChild.content);
    if (!m) continue;
    const type = m[1].toLowerCase();
    const family = CALLOUT_FAMILIES[type];
    if (!family) continue;
    const children = inline.children ?? [];
    const breakIndex = children.findIndex(isSourceLineBreak);
    // A title can start with a link, code or emphasis in the next token.
    // Preserve spaces between inline runs and default only an empty title.
    const titleContinues = (breakIndex < 0 ? children.length : breakIndex) > 1;
    const title = titleContinues ? m[3] : m[3].trim() || CALLOUT_DEFAULT_TITLES[type] || type;

    tokens[i].tag = "div";
    tokens[i].attrSet("class", "callout");
    tokens[i].attrSet("data-callout", family);
    // The matching close must swap tags too, otherwise the emitted
    // </blockquote> can't close the <div> and the rest of the document
    // gets swallowed into the callout
    tokens[closeIdx].tag = "div";

    pOpen.tag = "div";
    pOpen.hidden = false;
    pOpen.attrSet("class", "callout-title");
    pClose.tag = "div";
    pClose.hidden = false;
    firstChild.content = title;

    // Title is only the first line — the rest of the paragraph plus any
    // following blocks all go into a single callout-content wrapper
    const hasBody = breakIndex !== -1 && breakIndex < children.length - 1;
    const hasExtraBlocks = closeIdx > i + 4;
    lines ??= state.src.split("\n");
    const trailing = precedingBlanks(lines, tokens[i].map?.[1] ?? 0, true);
    if (!hasBody && !hasExtraBlocks && !trailing) continue;

    // The nested editor measures actual blank rows. Preserve them in both
    // previews without exposing the callout's children to page scroll mapping.
    for (let j = i + 4; j < closeIdx; j++) {
      const block = tokens[j];
      if (!block.map || block.hidden || block.nesting < 0 || block.type === "inline") continue;
      const laterItem = block.type === "list_item_open" && tokens[j - 1].type === "list_item_close";
      if (block.level !== pOpen.level && !laterItem) continue;
      const blanks = precedingBlanks(lines, block.map[0], true);
      if (blanks) block.attrSet("data-blank-lines", String(blanks));
    }

    const insertions: Token[] = [];
    if (hasBody) {
      const bodyChildren = children.slice(breakIndex + 1);
      inline.children = children.slice(0, breakIndex);
      const bodyOpen = new state.Token("paragraph_open", "p", 1);
      const bodyInline = new state.Token("inline", "", 0);
      bodyInline.children = bodyChildren;
      const bodyClose = new state.Token("paragraph_close", "p", -1);
      if (pOpen.map) bodyOpen.map = [pOpen.map[0] + 1, pOpen.map[1]];
      bodyOpen.level = pOpen.level;
      bodyClose.level = pClose.level;
      insertions.push(bodyOpen, bodyInline, bodyClose);
    }

    const open = new state.Token("callout_content_open", "div", 1);
    open.attrSet("class", "callout-content");
    if (trailing) open.attrSet("data-trailing-lines", String(trailing));
    const close = new state.Token("callout_content_close", "div", -1);
    tokens.splice(closeIdx, 0, close);
    tokens.splice(i + 4, 0, open, ...insertions);
  }
}

// ---- Embed: "![[target|label|WxH]]" → image or external URL ----

function embedRule(state: StateInline, silent: boolean): boolean {
  const { src, pos } = state;
  if (src.charCodeAt(pos) !== 0x21 || src.charCodeAt(pos + 1) !== 0x5b || src.charCodeAt(pos + 2) !== 0x5b) return false;
  const end = src.indexOf("]]", pos + 3);
  if (end === -1) return false;
  const inner = src.slice(pos + 3, end);
  if (!inner.trim() || inner.includes("\n")) return false;
  const spec = parseEmbedSpec(inner);
  if (!spec) return false;

  if (!silent) {
    const token = state.push("resource_embed", "", 0);
    token.content = spec.label ?? spec.target;
    token.meta = { embed: spec };
  }
  state.pos = end + 2;
  return true;
}

// ---- Inline tag: "#tag" → styled pill (same semantics as vault scan) ----

const TAG_PRECEDING = /[\s([{'">~*_（【]/;

function tagRule(state: StateInline, silent: boolean): boolean {
  const { src, pos } = state;
  if (src.charCodeAt(pos) !== 0x23) return false;
  const prev = pos > 0 ? src[pos - 1] : "";
  if (prev && !TAG_PRECEDING.test(prev)) return false;
  const m = TAG_RE.exec(src.slice(pos, state.posMax));
  if (!m) return false;
  const tag = m[1];
  if (!/\p{L}/u.test(tag) || /^\d+$/.test(tag)) return false;

  if (!silent) {
    const token = state.push("mdtag", "", 0);
    token.content = "#" + tag;
  }
  state.pos += m[0].length;
  return true;
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const md: MarkdownItType = new MarkdownIt({
  // Obsidian treats single newlines as line breaks and blocks raw HTML
  html: false,
  linkify: true,
  breaks: true,
  highlight: (str: string, lang: string): string => {
    const { html, lang: safeLang, highlighted } = highlightCode(str, lang);
    const cls = safeLang ? ` data-lang="${escapeAttr(safeLang)}"` : "";
    return `<pre class="md-code"${cls}><code${highlighted ? ' class="hljs"' : ""}>${html}</code></pre>`;
  },
});

installMarkdownTables(md);

md.core.ruler.after("inline", "callouts", transformCallouts);
// Match the editor's line-based layout. Run after callouts so the title is
// no longer part of the first body paragraph.
md.core.ruler.after("callouts", "standalone_images", (state) => {
  const tokens = state.tokens;
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type !== "paragraph_open") continue;
    const inline = tokens[i + 1];
    if (inline?.type !== "inline") continue;
    const children = inline.children ?? [];
    let lineStart = 0;
    for (let end = 0; end <= children.length; end++) {
      if (end < children.length && !isSourceLineBreak(children[end])) continue;
      const line = children.slice(lineStart, end);
      lineStart = end + 1;
      if (line.length === 1 && line[0].type === "object_reference" && line[0].content.startsWith("!") && parseReference(line[0].content)) {
        line[0].attrSet("class", "md-embed-standalone");
      }
      if (!line.every((child) =>
        child.type === "image" ||
        child.type === "resource_embed" ||
        child.type === "link_open" ||
        child.type === "link_close" ||
        (child.type === "text" && !child.content.trim())
      )) continue;
      for (const child of line) {
        if (child.type === "image") child.attrJoin("class", "md-img-standalone");
        else if (child.type === "resource_embed") child.attrJoin("class", "md-embed-standalone");
      }
      // Match the wrapping flex row in EmbedPreviewWidget. Leave linked
      // images alone so a wrapper can never cross an anchor boundary.
      const cards = line.filter(child => child.type !== "text");
      if (cards.length > 1 && cards.every(child => child.type === "image" || child.type === "resource_embed")) {
        const row = new state.Token("embed_row_open", "span", 1);
        row.attrSet("data-embed-row", "");
        children.splice(end, 0, new state.Token("embed_row_close", "span", -1));
        children.splice(end - line.length, 0, row);
        end += 2;
        lineStart = end + 1;
      }
    }
  }
});
// Ordered lists number themselves with a CSS counter, which cannot read the
// `start` attribute. Hand the offset to the stylesheet as a custom property so
// a list written as "5." still starts at five.
md.core.ruler.after("inline", "ordered_list_start", (state) => {
  for (const token of state.tokens) {
    if (token.type !== "ordered_list_open") continue;
    const start = Number(token.attrGet("start"));
    if (Number.isFinite(start) && start > 1) {
      token.attrSet("style", `--md-list-start:${start - 1}`);
    }
  }
});
md.use(markPlugin);
md.use(taskLists, { enabled: true, label: true });
// Obsidian-style $...$ / $$...$$ math (KaTeX options pass through as extras)
md.use(katex, { throwOnError: false });

md.inline.ruler.before("link", "resource_embed", embedRule);
md.inline.ruler.before("resource_embed", "tag", tagRule);
installReferences(md, "tag");

// Keep Markdown link hints in the app tooltip layer without changing source text.
md.renderer.rules.link_open = (tokens, index, options, _env, renderer) => {
  const hint = tokens[index].attrs?.find(([key]) => key === "title");
  if (hint) hint[0] = "data-tooltip";
  return renderer.renderToken(tokens, index, options);
};

// ---- Local asset URLs ----
// Images live on disk inside the vault, which the renderer can't fetch
// directly — they go through the vault-file:// protocol (electron/main.ts),
// which resolves the ref against the note's folder and the vault root.
// The helpers live in assetUrl.ts so embed code can import them without
// pulling in markdown-it.

// markdown-it renders synchronously; the context is only valid during a call
let assetCtx: AssetContext | null = null;

function embedBlockClass(token: Token): string {
  const cls = token.attrGet("class");
  return typeof cls === "string" && cls.includes("md-embed-standalone") ? " md-embed-block" : "";
}

function embedPresentation(token: Token, html: string): string {
  const data = token.meta?.presentation as BlockPresentation | undefined;
  return data ? `<span class="md-embed-presentation"${layoutAlignment(data)}>${html}${layoutCaption(data)}</span>` : html;
}

function imageSource(src: string, deferred: boolean, block: boolean) {
  const attrs = 'loading="lazy" decoding="async"';
  if (!deferred || !supportsPreview(src)) return `src="${escapeAttr(src)}" ${attrs}`;
  const placeholder = block ? imagePlaceholder() : imagePlaceholder(32, 24);
  return `src="${placeholder}" data-original="${escapeAttr(src)}" decoding="async"`;
}

md.renderer.rules.resource_embed = (tokens, idx, _options, env) => {
  const token = tokens[idx];
  const spec = token.meta?.embed as EmbedSpec | undefined;
  if (!spec) return md.utils.escapeHtml(token.content);
  const cls = `md-embed-card md-embed-card-${spec.kind} md-embed-${spec.kind}${embedBlockClass(token)}`;

  if (spec.kind === "image") {
    if (!assetCtx) return `<span class="md-img-missing">${md.utils.escapeHtml(spec.target)}</span>`;
    const label = spec.label ?? "";
    // Alignment and caption only apply to an image that owns its line; an
    // image sitting in a sentence keeps the inline flow untouched.
    const standalone = embedBlockClass(token) !== "";
    const align = standalone && spec.align && spec.align !== "center"
      ? ` md-embed-align-${spec.align}`
      : "";
    const caption = standalone && label
      ? `<span class="md-embed-caption">${md.utils.escapeHtml(label)}</span>`
      : "";
    return embedPresentation(token, `<span class="${cls}${align}"><img ${imageSource(assetSrc(spec.target, assetCtx), env?.deferImages === true, standalone)} alt="${escapeAttr(label)}"${imageSizeAttrs(clampImageSize(spec.size))}>${caption}</span>`);
  }

  const { title, detail } = linkCardText(spec.target, spec.label);
  const address = detail ? `<span class="md-embed-link-domain">${md.utils.escapeHtml(detail)}</span>` : "";
  return embedPresentation(token, `<span class="${cls}"><a class="md-embed-link-anchor" href="${escapeAttr(spec.target)}" rel="noreferrer noopener"><span class="md-embed-link-body"><span class="md-embed-link-label">${md.utils.escapeHtml(title)}</span>${address}</span></a></span>`);
};

md.renderer.rules.image = (tokens, idx, options, env) => {
  const token = tokens[idx];
  const rawAlt = String(token.content ?? "");
  const { size } = parseImageAlt(rawAlt);
  // Alt text is rendered from children (strips **/_/etc.), then the trailing
  // size token is removed from whichever form carried it
  const inlineText = md.renderer.renderInlineAsText(token.children ?? [], options, env);
  const alt = parseImageAlt(inlineText || rawAlt).alt;
  let src = String(token.attrGet("src") ?? "");
  if (src && !/^(https?:|data:|#|mailto:)/i.test(src)) {
    if (assetCtx) {
      src = vaultFileUrl(assetCtx.vaultPath, src.replace(/^[\\/]+/, ""), assetCtx.noteDir);
    } else {
      return `<span class="md-img-missing">${md.utils.escapeHtml(alt || src)}</span>`;
    }
  }
  const title = token.attrGet("title");
  const cls = token.attrGet("class");
  const block = typeof cls === "string" && cls.includes("md-img-standalone") ? " md-embed-block" : "";
  return embedPresentation(token, `<span class="md-embed-card md-embed-card-image md-embed-image${block}"><img${cls ? ` class="${escapeAttr(String(cls))}"` : ""} ${imageSource(src, env?.deferImages === true, !!block)} alt="${escapeAttr(alt)}"${title ? ` data-tooltip="${escapeAttr(String(title))}"` : ""}${imageSizeAttrs(clampImageSize(size))}></span>`);
};

md.renderer.rules.mdtag = (tokens, idx) => {
  return `<span class="md-tag">${md.utils.escapeHtml(tokens[idx].content)}</span>`;
};

// Recognize the dedicated layout comment as a block while raw HTML stays
// disabled. The block parser leaves comments inside code fences alone.
md.block.ruler.before("paragraph", "island_block_layout", (state, start, _end, silent) => {
  const line = state.src.slice(state.bMarks[start] + state.tShift[start], state.eMarks[start]);
  const payload = blockLayoutPayload(line);
  if (payload == null) return false;
  if (!silent) {
    state.line = start + 1;
    const token = state.push("island_block_layout", "", 0);
    token.map = [start, start + 1];
    token.content = payload;
  }
  return true;
});
md.core.ruler.after("standalone_images", "island_block_layout", (state) => {
  const { tokens } = state;
  if (!tokens.some((token) => token.type === "island_block_layout")) return;
  const lines = state.src.split("\n");
  const opening = new Map<Token, Token>();
  const closing = new Map<Token, Token>();
  tokens.forEach((record, index) => {
    if (record.type !== "island_block_layout" || !index) return;
    const last = tokens[index - 1];
    if (last.level !== record.level) return;
    let start = index - 1;
    if (last.nesting === -1) {
      const type = last.type.replace(/_close$/, "_open");
      while (start >= 0 && !(tokens[start].type === type && tokens[start].level === last.level)) start--;
    }
    const first = tokens[start];
    const end = first?.map?.[1];
    if (!first || end == null || record.map?.[0] !== end + 1 || !/^[\t >]*$/.test(lines[end])) return;
    const quoteDepth = (line: string) => /^(?:[\t ]*>)*[\t ]*/.exec(line)?.[0].split(">").length;
    if (quoteDepth(lines[end]) !== quoteDepth(lines[end + 1])) return;
    const presentation = parseBlockPresentation(record.content);
    if (first.type === "paragraph_open") {
      const children = tokens[start + 1]?.children ?? [];
      let lineStart = children.length;
      while (lineStart && !isSourceLineBreak(children[lineStart - 1])) lineStart--;
      const embeds = children.slice(lineStart).filter((token) => /\bmd-(?:img|embed)-standalone\b/.test(String(token.attrGet("class") ?? "")));
      if (embeds.length === 1) {
        const embed = embeds[0];
        if (embed.type === "object_reference" && parseReference(embed.content)?.ref.kind !== "media") return;
        embed.meta = { ...embed.meta, presentation };
      }
      return;
    }

    if (first.type === "table_open" && presentation.w) {
      let parent = first.level > 0 ? start - 1 : -1;
      while (parent >= 0 && (tokens[parent].level >= first.level || tokens[parent].type === "callout_content_open")) parent--;
      const insideCallout = tokens[parent]?.type === "blockquote_open" && tokens[parent].attrGet("class") === "callout";
      const columns = tokens.slice(start + 1, index).filter((token) =>
        token.type === "th_open" && token.level === first.level + 3).length;
      if ((first.level === 0 || insideCallout) && presentation.w.length === columns) {
        first.meta = { ...first.meta, widths: presentation.w };
      }
    }
    const isCallout = first.type === "blockquote_open" && first.attrGet("class") === "callout";
    if (first.type !== "fence" && first.type !== "table_open" && first.type !== "math_block" && !isCallout) return;
    if (first.type === "math_block") {
      const unquote = (line: string) => line.replace(/^(?:[\t ]*>[ \t]?)+/, "");
      const startLine = first.map![0];
      if (!displayMathBounds(unquote(lines[startLine]), unquote(lines[end - 1]), end === startLine + 1)) return;
    }
    if (first.type === "fence" || isCallout) delete presentation.align;
    if (!presentation.align && !presentation.caption) return;
    const open = new state.Token("island_layout_open", "div", 1);
    const close = new state.Token("island_layout_close", "div", -1);
    open.meta = { presentation };
    close.meta = { presentation };
    opening.set(first, open);
    closing.set(last, close);
  });
  if (opening.size) state.tokens = tokens.flatMap((token) => {
    const open = opening.get(token);
    const close = closing.get(token);
    return [...(open ? [open] : []), token, ...(close ? [close] : [])];
  });
});

function layoutAlignment(data: BlockPresentation): string {
  return data.align ? ` data-block-align="${data.align}"` : "";
}

function layoutCaption(data: BlockPresentation): string {
  return data.caption ? `<span class="md-block-caption">${md.utils.escapeHtml(data.caption)}</span>` : "";
}

md.renderer.rules.island_block_layout = () => "";
md.renderer.rules.island_layout_open = (tokens, index) =>
  `<div class="md-block-layout"${layoutAlignment(tokens[index].meta?.presentation as BlockPresentation)}>`;
md.renderer.rules.island_layout_close = (tokens, index) =>
  layoutCaption(tokens[index].meta?.presentation as BlockPresentation) + "</div>\n";

// Scroll container so wide tables scroll without stretching the card to the
// full text width (also gives the rounded bordered frame a clip box)
md.renderer.rules.table_open = (tokens, index) => {
  const widths = tokens[index].meta?.widths as number[] | null | undefined;
  if (!widths) return '<div class="md-table-wrap"><table>';
  const columns = widths.map((width) => `<col style="width:${width}px">`).join("");
  return `<div class="md-table-wrap"><table class="md-table-fixed" style="width:${tableLayoutWidth(widths)}px"><colgroup>${columns}</colgroup>`;
};
md.renderer.rules.table_close = () => "</table></div>";

// These renderers supply their own outer tag instead of using renderToken.
// Put the source range on the visible box, including the table's scroll frame.
for (const name of ["table_open", "fence", "math_block"]) {
  const render = md.renderer.rules[name];
  if (!render) continue;
  md.renderer.rules[name] = (tokens, index, options, env, renderer) => {
    const html = render(tokens, index, options, env, renderer);
    const token = tokens[index];
    return token.attrGet("data-source-end") == null && token.attrGet("data-blank-lines") == null ? html
      : html.replace(/^<\w+/, tag => tag + renderer.renderAttrs(token));
  };
}

// Map whole top-level blocks, but split long lists at item boundaries. Keep
// the contents of atomic cards (including lists in callouts) in one box.
md.core.ruler.push("preview_blocks", state => {
  if (!state.env?.mapSource) return;
  const offset = Number(state.env.sourceLineOffset) || 0;
  const lines = state.src.split("\n");
  // CM gives every final newline its own selectable row. Include those
  // rows in the preview's height so the last paragraph stays put at End.
  let bodyEnd = lines.length;
  while (bodyEnd && !lines[bodyEnd - 1].trim()) bodyEnd--;
  state.env.trailingLines = lines.length - bodyEnd;
  let inList = false;
  let listStart = -1;
  for (const token of state.tokens) {
    if (!token.map || token.hidden || token.nesting < 0 || token.type === "inline") continue;
    if (token.level === 0) {
      inList = token.type === "bullet_list_open" || token.type === "ordered_list_open";
      if (inList) listStart = token.map[0];
    } else if (!inList || token.type !== "list_item_open") continue;

    const [start, end] = token.map;
    let last = end;
    // markdown-it includes trailing blank lines in a list's map.
    while (last > start + 1 && !lines[last - 1]?.trim()) last--;
    token.attrSet("data-source-line", String(offset + start + 1));
    token.attrSet("data-source-end", String(offset + last));
    if (token.type === "list_item_open" && start === listStart) continue;
    const blanks = precedingBlanks(lines, start);
    if (blanks) token.attrSet("data-blank-lines", String(blanks));
  }
});

// ---- Heading ids + outline extraction ----
// Runs at the parse level so the outline is independent of DOM mutations
// (folding moves headings deeper into wrappers)

export interface HeadingOutline {
  id: string;
  level: number;
  text: string;
}

function inlinePlainText(token: Token): string {
  let out = "";
  for (const child of token.children ?? []) {
    if (child.type === "text" || child.type === "code_inline" || child.type === "math_inline" || child.type === "mdtag") {
      out += child.content;
    } else if (child.type === "softbreak" || child.type === "hardbreak") {
      out += " ";
    }
  }
  return out.replace(/[*_~=`$]+/g, "").trim();
}

md.core.ruler.push("heading_outline", (state) => {
  const env = (state.env ??= {}) as { outline?: HeadingOutline[]; sourceLineOffset?: number };
  env.outline = [];
  const keys = new FoldKeyCounter();
  let index = 0;
  for (let i = 0; i < state.tokens.length; i++) {
    const token = state.tokens[i];
    if (token.type !== "heading_open") continue;
    const m = /^h([1-6])$/i.exec(token.tag);
    if (!m) continue;
    const id = `hd-${index++}`;
    token.attrSet("id", id);
    if (token.map) token.attrSet("data-source-line", String(token.map[0] + (env.sourceLineOffset ?? 0) + 1));
    const inline = state.tokens[i + 1];
    if (token.level === 0) token.attrSet("data-fold-key", keys.next(Number(m[1]), inline?.content ?? ""));
    env.outline.push({
      id,
      level: Number(m[1]),
      text: inline ? inlinePlainText(inline) : "",
    });
  }
});

export interface RenderResult {
  html: string;
  frontmatter: Record<string, unknown> | null;
  outline: HeadingOutline[];
  trailingLines: number;
}

// Keep formatting on the same block and inline grammar as the reader.
export function noteFormatting(source: string) {
  return formatNoteChanges(source, md);
}

export function stripFrontmatter(src: string): { body: string; frontmatter: Record<string, unknown> | null } {
  const { raw, data } = splitFrontmatter(src);
  return { body: src.slice(raw.length), frontmatter: data };
}

// CodeMirror only mounts a window. Build the sequence at open time from the
// same tokens as reading mode, without rendering HTML or requesting any files.
export function noteMedia(src: string, ctx: AssetContext) {
  const { body } = stripFrontmatter(src);
  const offset = (src.slice(0, src.length - body.length).match(/\n/g) ?? []).length + 1;
  const entries: { line: number; item: ViewerEntry }[] = [];
  let line = offset;
  for (const block of md.parse(body, {})) {
    if (block.map) line = offset + block.map[0];
    if (block.type !== "inline") continue;
    for (const token of block.children ?? []) {
      if (isSourceLineBreak(token)) { line++; continue; }
      const caption = (token.meta?.presentation as BlockPresentation | undefined)?.caption;
      if (token.type === "object_reference") {
        const item = mediaPreview(token.content, caption);
        if (item) entries.push({ line, item });
      } else if (token.type === "resource_embed") {
        const spec = token.meta?.embed as EmbedSpec | undefined;
        if (spec?.kind === "image") entries.push({ line, item: { src: assetSrc(spec.target, ctx), alt: spec.label || caption } });
      } else if (token.type === "image") {
        const target = String(token.attrGet("src") ?? "");
        if (target) entries.push({ line, item: { src: assetSrc(target, ctx), alt: caption || parseImageAlt(token.content).alt } });
      }
    }
  }
  return entries;
}

export function renderInlineMarkdown(src: string, assetContext?: AssetContext | null): string {
  assetCtx = assetContext ?? null;
  try {
    return md.renderInline(src);
  } finally {
    assetCtx = null;
  }
}

export function renderMarkdown(src: string, assetContext?: AssetContext | null, mapSource = false): RenderResult {
  const { body, frontmatter } = stripFrontmatter(src);
  assetCtx = assetContext ?? null;
  try {
    const env = {
      mapSource,
      trailingLines: 0,
      outline: [] as HeadingOutline[],
      deferImages: true,
      sourceLineOffset: (src.slice(0, src.length - body.length).match(/\n/g) ?? []).length,
    };
    const html = md.render(body, env);
    return { html, frontmatter, outline: env.outline, trailingLines: env.trailingLines };
  } finally {
    assetCtx = null;
  }
}
