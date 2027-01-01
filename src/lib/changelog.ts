import changelog, { type ChangelogEntry } from "../data/changelog";
import { searchTerms } from "../shared/search";

export const releaseMonths = [...new Set(changelog.map(entry => entry.date.slice(0, 7)))];

function excerpt(line: string, term: string) {
  const index = line.toLowerCase().indexOf(term);
  const start = Math.max(0, index - 22);
  const end = Math.max(start + 60, index + term.length + 12);
  return (start ? "…" : "") + line.slice(start, end) + (end < line.length ? "…" : "");
}

// Each remaining term must occur somewhere in the same release, even across groups.
function preview(entry: ChangelogEntry, keywords: string[]) {
  const lines = typeof entry.summary === "string" ? [entry.summary] : entry.summary;
  if (!keywords.length) return lines;

  const text = [
    ...lines,
    ...(entry.highlights ?? []).flatMap(group => [group.title, group.description, ...group.items]),
    ...(entry.changes ?? []),
    entry.description ?? "",
  ];
  const hits: string[] = [];
  for (const term of keywords) {
    // Two terms can be farther apart than a single excerpt of the same line.
    if (hits.some(hit => hit.toLowerCase().includes(term))) continue;
    const line = text.find(value => value.toLowerCase().includes(term));
    if (!line) return null;
    hits.push(lines.includes(line) ? line : excerpt(line, term));
  }
  return hits;
}

export function releaseHistory(query: string, scope: string, limit: number) {
  const terms = searchTerms(query);
  // Select releases by version prefix, ignoring version mentions in the notes.
  const versions = terms.filter(term => /^(?:v\d+|v?\d+\.\d+(?:\.\d+)?)$/.test(term));
  const keywords = terms.filter(term => !versions.includes(term));
  const days = new Map<string, { entry: ChangelogEntry; lines: string[] }[]>();
  let count = 0;
  for (const entry of changelog) {
    if (scope === "milestones" ? !entry.milestone : !entry.date.startsWith(scope)) continue;
    if (entry.archiveOnly && !scope && !terms.length) continue;
    if (!versions.every(term => (entry.version + ".").startsWith(term.replace(/^v/, "") + "."))) continue;
    const lines = preview(entry, keywords);
    if (!lines) continue;
    count++;
    if (count > limit) continue;
    const day = days.get(entry.date) ?? [];
    day.push({ entry, lines });
    days.set(entry.date, day);
  }
  return { days, count, versions, keywords };
}
