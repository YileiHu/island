// Image references in note Markdown, extracted for the attachment cleaner.
//
// The cleaner deletes files, so this parser must never miss a syntax the
// editor can render. Besides the two supported image forms it also collects
// every "*.ext" token in the text, which keeps files referenced by
// reference-style links, raw HTML or plain prose. Over-keeping is harmless;
// under-keeping would delete a live image.

const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|svg|bmp|avif|ico)$/i;

// "![alt](src "title")" — src may be wrapped in angle brackets.
const INLINE_IMAGE_RE = /!\[[^\]\n]*\]\(([^)\n]*)\)/g;
// "![[target|label|align|WxH]]" — only the first segment is the target.
const EMBED_IMAGE_RE = /!\[\[([^\]\n]*)\]\]/g;
// Any image-looking token: keeps refs the two forms above cannot express.
const IMAGE_TOKEN_RE = /[^\s"'`<>()[\]{}|*]+\.(?:png|jpe?g|gif|webp|svg|bmp|avif|ico)/gi;

// Remote and protocol targets are not vault files. An unknown scheme falls
// through to the name gate instead, which only ever keeps files.
const REMOTE_RE = /^(?:https?|data|blob|mailto|file|vault-file|diary-file|growth-cover|pdf-[a-z]+|app):/i;

export interface NoteImageReferences {
  /** Local targets found in image syntax, deduped. */
  refs: string[];
  /** Lowercased file names of every image-looking token in the note. */
  names: string[];
}

export function isImageFileName(value: string): boolean {
  return IMAGE_EXT_RE.test(value);
}

export function isRemoteImageRef(ref: string): boolean {
  return REMOTE_RE.test(ref);
}

/** Lowercased last path segment, decoded so "%20" matches the real name. */
export function imageNameOf(ref: string): string {
  const clean = ref.replace(/\\/g, "/").trim();
  const name = clean.slice(clean.lastIndexOf("/") + 1);
  try {
    return decodeURIComponent(name).toLowerCase();
  } catch {
    return name.toLowerCase();
  }
}

/** "<src>" / "src \"title\"" → bare src. */
function cleanTarget(raw: string): string {
  let value = raw.trim();
  // Angle brackets are the only way to write a path containing spaces.
  if (value.startsWith("<")) {
    const end = value.indexOf(">");
    if (end > 0) value = value.slice(1, end).trim();
  }
  const titled = value.match(/^(.*?)\s+(?:"[^"]*"|'[^']*')$/);
  if (titled) value = titled[1].trim();
  return value;
}

export function collectImageReferences(markdown: string): NoteImageReferences {
  const refs: string[] = [];
  const seen = new Set<string>();
  const names = new Set<string>();

  const addRef = (raw: string): void => {
    const target = cleanTarget(raw);
    if (!target || !isImageFileName(target) || seen.has(target)) return;
    seen.add(target);
    refs.push(target);
    names.add(imageNameOf(target));
  };

  for (const match of markdown.matchAll(EMBED_IMAGE_RE)) {
    addRef((match[1] ?? "").split("|")[0] ?? "");
  }
  for (const match of markdown.matchAll(INLINE_IMAGE_RE)) {
    addRef(match[1] ?? "");
  }
  for (const match of markdown.matchAll(IMAGE_TOKEN_RE)) {
    names.add(imageNameOf(match[0]));
  }

  return { refs, names: Array.from(names) };
}
