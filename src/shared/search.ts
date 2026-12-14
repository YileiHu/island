export function searchTerms(query: string) {
  return [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))];
}

// Lower scores appear first. Keep the same order across the worker and UI.
export function searchScore(terms: string[], title: string, detail: string) {
  const name = title.toLowerCase();
  const phrase = terms.join(" ");
  if (name === phrase) return 0;
  if (name.startsWith(phrase)) return 1;
  if (terms.every(term => name.includes(term))) return 2;
  const extra = detail.toLowerCase();
  return terms.every(term => name.includes(term) || extra.includes(term)) ? 3 : -1;
}
