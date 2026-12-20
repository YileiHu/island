/** Compare editor text with SQLite values using CodeMirror's line endings. */
export function growthText(value: string): string {
  return value.replace(/\r\n?/g, "\n");
}

export function growthMarkdown(value: string): string {
  const text = growthText(value);
  return text.trim() ? text : "";
}
