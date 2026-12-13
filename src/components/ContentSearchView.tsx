import { useEffect, useMemo, useRef, useState } from "react";
import { FileText, Search, SearchX } from "lucide-react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useT } from "../i18n";
import { useDebouncedValue } from "../lib/useDebouncedValue";
import { useSettings } from "../lib/settings";
import { resolveTagColor, type PaletteColor } from "../lib/colors";
import { type CollectionData } from "./collectionTypes";
import { toRelativePath } from "./useCollections";
import { noteKey } from "../lib/workspace/types";
import EmptyState from "./EmptyState";
import { Skeleton } from "./Skeleton";
import Badge from "./Badge";
import { noteDocId } from "../lib/workspace/types";
import OpenDocumentBadge from "./OpenDocumentBadge";
import ItemRow from "./ItemRow";
import SearchHighlight from "./SearchHighlight";
import Spinner from "./Spinner";

interface Props {
  vaultPath: string;
  collections: CollectionData[];
  query: string;
  onOpenNote: (note: { path: string; title: string }) => void;
}

interface Membership {
  collection: string;
  group: string | null;
  color: PaletteColor;
}

export default function ContentSearchView({ vaultPath, collections, query, onOpenNote }: Props) {
  const { t } = useT();
  const { values } = useSettings();

  const membershipsByPath = useMemo(() => {
    const map = new Map<string, Membership>();
    for (const c of collections) {
      // Group membership uses the collection's own color, never the group's
      const color = resolveTagColor(c.name);
      for (const np of c.notePaths) map.set(noteKey(np), { collection: c.name, group: null, color });
      for (const g of c.groups ?? []) {
        for (const np of g.notePaths) map.set(noteKey(np), { collection: c.name, group: g.name, color });
      }
    }
    return map;
  }, [collections]);
  const debouncedQuery = useDebouncedValue(query, 300);
  const [results, setResults] = useState<{ path: string; title: string; snippet: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [resultQuery, setResultQuery] = useState("");
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const seqRef = useRef(0);

  useEffect(() => {
    setResults([]);
    setResultQuery("");
    setFailed(false);
    setLoading(false);
    seqRef.current++;
  }, [vaultPath]);

  useEffect(() => {
    const q = debouncedQuery.trim();
    const seq = ++seqRef.current;
    if (!q) {
      setResults([]);
      setResultQuery("");
      setFailed(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    setFailed(false);
    window.desktop
      .searchNoteContents(vaultPath, q)
      .then((hits) => {
        if (seq !== seqRef.current) return;
        setResults(hits);
        setResultQuery(q);
        setLoading(false);
      })
      .catch(() => {
        if (seq !== seqRef.current) return;
        setFailed(true);
        setResultQuery("");
        setResults([]);
        setLoading(false);
      });
  }, [debouncedQuery, vaultPath, attempt]);

  const terms = resultQuery.split(/\s+/).filter(Boolean);

  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: results.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 80,
    overscan: 8,
  });

  return (
    <div className="flex-1 flex flex-col min-h-0" aria-busy={loading}>
      <div className="shrink-0 overflow-hidden px-[clamp(16px,3%,44px)] [scrollbar-gutter:stable]">
        <div className="mx-auto flex h-10 max-w-6xl items-center gap-3 px-2 text-caption font-medium tabular-nums text-tertiary">
          {resultQuery && (
            <span>{t["vault.contentSearchCount"].replace("{count}", String(results.length))}</span>
          )}
          {resultQuery && results.length >= values.search_result_limit && (
            <span className="text-muted">
              {t["vault.resultLimitHint"].replace("{count}", String(values.search_result_limit))}
            </span>
          )}
          {loading && <Spinner size={13} className="flex-shrink-0" />}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-[clamp(16px,3%,44px)] pb-6 [scrollbar-gutter:stable]" ref={scrollRef}>
        {failed ? (
          <EmptyState
            size="module"
            icon={<SearchX size={36} className="text-warning" />}
            title={t["vault.searchFailed"]}
            description={t["vault.searchRecovery"]}
            cta={{ label: t["vault.retry"], onClick: () => setAttempt((value) => value + 1) }}
          />
        ) : loading && results.length === 0 ? (
          <div className="mx-auto max-w-6xl" aria-hidden>
            {Array.from({ length: 5 }, (_, index) => (
              <div key={index} className="flex h-20 items-start gap-3 px-3 py-3">
                <Skeleton className="size-4" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3 w-1/3" />
                  <Skeleton className="h-2.5 w-5/6" />
                  <Skeleton className="h-2.5 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : resultQuery && results.length === 0 ? (
          <EmptyState
            size="module"
            icon={<Search size={36} strokeWidth={1.4} className="text-tertiary" />}
            title={t["vault.contentSearchEmpty"]}
            description={t["vault.searchHint"]}
          />
        ) : (
          <div className="mx-auto max-w-6xl" style={{ height: `${virtualizer.getTotalSize()}px`, position: "relative" }}>
            {virtualizer.getVirtualItems().map((virtualRow) => {
              const hit = results[virtualRow.index];
              const relKey = noteKey(toRelativePath(hit.path, vaultPath));
              const membership = membershipsByPath.get(relKey);
              return (
                <div
                  key={hit.path}
                  data-index={virtualRow.index}
                  ref={virtualizer.measureElement}
                  style={{
                    position: "absolute", top: 0, left: 0, width: "100%",
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                >
                  <ItemRow
                    onPrimaryClick={() => onOpenNote({ path: hit.path, title: hit.title })}
                    tooltip={hit.path}
                    trailing={<OpenDocumentBadge id={noteDocId(hit.path)} />}
                    multiline
                    className="min-h-16"
                    leading={<FileText size={16} className="mt-1 shrink-0 text-muted" />}
                    title={(
                      <span className="block py-0.5">
                        <span className="flex min-w-0 items-center gap-3">
                          <span className="truncate font-medium leading-6">
                            <SearchHighlight text={hit.title} terms={terms} />
                          </span>
                          {membership && (
                            <Badge palette={membership.color} className="max-w-[40%] shrink-0">
                              <span className="truncate">
                                {membership.group ? `${membership.collection} › ${membership.group}` : membership.collection}
                              </span>
                            </Badge>
                          )}
                        </span>
                        <span className="mt-1 line-clamp-2 whitespace-normal break-words text-control leading-relaxed text-tertiary">
                          <SearchHighlight text={hit.snippet} terms={terms} />
                        </span>
                      </span>
                    )}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
