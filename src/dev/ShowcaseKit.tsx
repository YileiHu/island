import type { ReactNode } from "react";
import { useT } from "../i18n";
import en from "./i18n/en";
import zh from "./i18n/zh";

export function useCopy() {
  const { t, lang } = useT();
  const copy = lang === "zh" ? zh : en;
  return { copy, t, lang, titles: [copy.entryOne, copy.entryTwo, copy.entryThree] };
}

// Keep the component names searchable and visible even when the UI language changes.
export function Sample({ name, note, tools, children }: {
  name: string;
  note?: string;
  tools?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="break-words text-control font-semibold text-secondary">{name}</h2>
          {note && <p className="mt-1 text-caption leading-relaxed text-tertiary">{note}</p>}
        </div>
        {tools}
      </div>
      <div className="rounded-card border border-line bg-surface p-4 sm:p-5">{children}</div>
    </section>
  );
}

export function Line({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3">{children}</div>;
}
