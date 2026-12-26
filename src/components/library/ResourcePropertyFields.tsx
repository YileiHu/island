import { useState, type ReactNode } from "react";
import { formatFileSize } from "../../lib/format";
import { invalidResourceName, propertyErrorKey } from "../../lib/resourceName";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import ObjectInfoDialog, { ObjectFacts, PropertyPath, propertyIcon, type PropertyKind, type Fact } from "../ObjectInfoDialog";
import type { ObjectTarget } from "../../shared/models";
import Input from "../Input";
import { SettingBlock } from "../settings/controls";

export function PropertyLabel({ label, hint }: { label: string; hint: string }) {
  return <span className="flex items-baseline gap-2">
    <span className="shrink-0">{label}</span>
    <span className="truncate text-caption font-normal text-tertiary" data-tooltip={hint}>{hint}</span>
  </span>;
}

export function PropertyDialog({ target, kind, filename, file, reveal, title, onTitle, children, facts, highlights = [], actions, dirty, close, save, missing }: {
  target?: ObjectTarget;
  file: { filePath: string | null; bytes: number; createdAt: string | null; modifiedAt: string | null; format?: string };
  reveal: () => Promise<unknown>;
  kind: PropertyKind; filename: string; title: string; onTitle: (value: string) => void;
  children: ReactNode; facts: Fact[]; highlights?: string[]; actions?: ReactNode; dirty: boolean; missing?: boolean;
  close: () => void; save: () => Promise<boolean>;
}) {
  const { t, lang } = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const ext = filename.slice(filename.lastIndexOf("."));
  const path = file.filePath;
  const type = kind === "note" ? "Markdown" : kind === "canvas" ? t["insert.canvas"] : kind === "pdf" ? "PDF"
    : `${file.format?.toUpperCase()} ${t[`gallery.${kind}`]}`;
  const time = (stamp: string | null) => stamp ? new Date(stamp).toLocaleString(lang) : "—";
  const details: Fact[] = [
    [t["properties.type"], type],
    [t["gallery.layout.bytes"], formatFileSize(file.bytes)],
    [t["properties.created"], time(file.createdAt)],
    [t["properties.modified"], time(file.modifiedAt)],
    ...facts,
  ];
  const invalid = !missing && title + ext !== filename && invalidResourceName(title, ext);
  async function submit() {
    if (busy || invalid || !dirty) return;
    setBusy(true);
    try {
      if (await save()) close();
    } catch (error) {
      toast(t[propertyErrorKey(error)], "error");
    } finally { setBusy(false); }
  }
  return (
    <ObjectInfoDialog title={t[`properties.${kind}`]} icon={propertyIcon(kind)} subjectName={title.trim() ? title + ext : filename} target={target} actions={actions}
      busy={busy} invalid={invalid} dirty={dirty} close={close} save={submit}>
      <div>
        {missing && <p className="text-control text-danger">{t["gallery.lost"]}</p>}
        <SettingBlock label={<span className="flex flex-wrap items-baseline justify-between gap-2">
          {t["properties.name"]}
          <span className="text-caption font-normal tabular-nums text-tertiary">{[...highlights, formatFileSize(file.bytes)].join(" · ")}</span>
        </span>}>
          <div className="flex items-center gap-2">
            <Input className="min-w-0 flex-1 !text-section font-medium" disabled={missing} value={title} maxLength={255 - ext.length}
              onChange={event => onTitle(event.target.value)} aria-label={t["properties.name"]} />
            <span className="text-control text-tertiary">{ext}</span>
          </div>
          {invalid && <p className="mt-1 text-control text-danger">{t["properties.invalid"]}</p>}
        </SettingBlock>
        {children}
      </div>
      <PropertyPath path={path ?? ""} reveal={missing ? undefined : reveal} />
      <ObjectFacts title={t["properties.details"]} facts={details} summary={file.modifiedAt ? `${t["properties.modified"]} · ${time(file.modifiedAt)}` : undefined} />
    </ObjectInfoDialog>
  );
}
