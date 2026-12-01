/**
 * Pure diary helpers shared by the main process and the renderer: date keys,
 * file naming, and the "empty body" rule.
 */

const pad2 = (value: number) => String(value).padStart(2, "0");

function dateKeyOf(year: number, month: number, day: number): string | null {
  if (year < 1970 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function isDiaryDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  return dateKeyOf(Number(match[1]), Number(match[2]), Number(match[3])) === value;
}

export function diaryFileName(date: string): string {
  return `${date}.md`;
}

/** Whitespace and Markdown separators do not make a diary entry. */
export function isDiaryBodyEmpty(body: string): boolean {
  const cleaned = body
    .replace(/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/gm, "")
    .trim();
  return cleaned.length === 0;
}

/** Raw body preview; the renderer strips Markdown before showing it. */
export function diaryPreview(body: string, maxLength = 260): string {
  return body.trim().slice(0, maxLength);
}
