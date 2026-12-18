// Turn a relative markdown link ("../dir/Note.md") into a vault-absolute
// path-shaped target string
export function resolveRelativeLink(href: string, notePath: string): string {
  try { href = decodeURIComponent(href); } catch { /* Preserve literal percent signs. */ }
  const segments = notePath.replace(/\\/g, "/").split("/").slice(0, -1);
  for (const part of href.replace(/\\/g, "/").split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") segments.pop();
    else segments.push(part);
  }
  return segments.join("/");
}

