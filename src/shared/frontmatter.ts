import { load as loadYaml, JSON_SCHEMA } from "js-yaml";

/**
 * The YAML frontmatter block at the top of a note. Kept in `shared` so the
 * reading pipeline and the editor's frontmatter card parse the same shape;
 * the regex never matches a block that does not start on the first line.
 */
export const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

export interface FrontmatterParts {
  data: Record<string, unknown> | null;
  /** The raw block including both delimiters; empty when there is none. */
  raw: string;
}

export function splitFrontmatter(src: string): FrontmatterParts {
  const match = FRONTMATTER_RE.exec(src);
  if (!match) return { data: null, raw: "" };
  let data: Record<string, unknown> | null = null;
  try {
    // JSON_SCHEMA keeps date-like scalars as strings; YAML's default schema
    // turns `2026-11-30` into a Date, which the card would render as a
    // timestamp.
    const loaded = loadYaml(match[1], { schema: JSON_SCHEMA });
    if (loaded && typeof loaded === "object" && !Array.isArray(loaded)) {
      data = loaded as Record<string, unknown>;
    }
  } catch {
    // Malformed YAML: treat the block as absent so the source stays visible.
  }
  return { data, raw: match[0] };
}
