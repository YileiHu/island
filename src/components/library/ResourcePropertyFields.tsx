import { useState, type ReactNode } from "react";
import { formatFileSize } from "../../lib/format";
import { Copy, FolderOpen } from "lucide-react";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { CollectionIcon } from "../../lib/collectionIcons";
import { collectionColor } from "../../lib/colors";
import Button from "../Button";
import ObjectInfoDialog, { ObjectFacts, type Fact } from "../ObjectInfoDialog";
import type { FileObjectKind, ObjectTarget } from "../../shared/models";
import Input from "../Input";
import SelectButton from "../SelectButton";
import { FolderPathField, SettingBlock } from "../settings/controls";

export function PropertyLabel({ label, hint }: { label: string; hint: string }) {
  return <span className="flex items-baseline gap-2">
    <span className="shrink-0">{label}</span>
    <span className="truncate text-caption font-normal text-tertiary" data-tooltip={hint}>{hint}</span>
  </span>;
}

export function OwnerField({ value, options, change, group }: {
  value: string; options: { id: string; name: string; color?: string; icon?: string }[];
  change: (value: string) => void; group?: boolean;
}) {
  const { t } = useT();
  return <SettingBlock label={t[group ? "properties.group" : "properties.owner"]}>
    <SelectButton className="w-full" value={value} onChange={change} emptyLabel={t["properties.none"]}
      options={options.map(item => ({ value: item.id, label: item.name,
        icon: <span style={{ color: collectionColor(item.color).bar }}><CollectionIcon icon={item.icon} /></span> }))} />
  </SettingBlock>;
}

export function PropertyDialog({ target, kind, filename, file, reveal, title, onTitle, children, facts, actions, dirty, close, save, missing }: {
  target?: ObjectTarget;
  file: { filePath: string | null; bytes: number; createdAt: string | null; modifiedAt: string | null; format?: string };
  reveal: () => Promise<unknown>;
  kind: FileObjectKind | "image" | "video"; filename: string; title: string; onTitle: (value: string) => void;
  children: ReactNode; facts: Fact[]; actions?: ReactNode; dirty: boolean; missing?: boolean;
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
  const invalid = !missing && title + ext !== filename && (!title.trim() || title !== title.trim() || title.startsWith(".") ||
    /[\\/:*?"<>|]/.test(title) || title.length + ext.length > 255);
  async function submit() {
    if (busy || invalid || !dirty) return;
    setBusy(true);
    try {
      if (await save()) close();
    } catch (error) {
      const code = String(error);
      toast(t[code.includes("RESOURCE_CONFLICT") ? "properties.conflict" : code.includes("RESOURCE_BUSY") ? "properties.busy"
        : code.includes("GALLERY_NEW_REQUIRED") ? "properties.version" : code.includes("INVALID_NAME") ? "properties.invalid"
        : code.includes("PARTIAL_SAVE") ? "properties.partial" : "properties.unavailable"], "error");
    } finally { setBusy(false); }
  }
  const split = Math.max(path?.lastIndexOf("/") ?? -1, path?.lastIndexOf("\\") ?? -1) + 1;
  return (
    <ObjectInfoDialog title={filename} target={target} actions={actions}
      busy={busy} invalid={invalid} dirty={dirty} close={close} save={submit}>
      <div>
        {missing && <p className="text-control text-danger">{t["gallery.lost"]}</p>}
        <SettingBlock label={t["properties.name"]}>
          <div className="flex items-center gap-2">
            <Input className="min-w-0 flex-1" disabled={missing} value={title} maxLength={255 - ext.length}
              onChange={event => onTitle(event.target.value)} aria-label={t["properties.name"]} />
            <span className="text-control text-tertiary">{ext}</span>
          </div>
          {invalid && <p className="mt-1 text-control text-danger">{t["properties.invalid"]}</p>}
        </SettingBlock>
        {children}
      </div>
      <ObjectFacts title={t["properties.facts"]} facts={details} />
      <div className="space-y-1">
        <div className="text-caption text-tertiary">{t["properties.path"]}</div>
        <FolderPathField placeholder="—" value={path && (
          <span className="flex select-text" data-tooltip={path}>
            <span className="truncate">{path.slice(0, split)}</span>
            <span className="max-w-[65%] shrink-0 truncate">{path.slice(split)}</span>
          </span>
        )}
          actions={path && <>
            <Button size="icon-sm" variant="ghost" disabled={missing} title={t["menu.showInExplorer"]}
              onClick={() => void reveal().catch(() => toast(t["properties.revealFailed"], "error"))}><FolderOpen size={15} /></Button>
            <Button size="icon-sm" variant="ghost" title={t["properties.copy"]} onClick={() => void navigator.clipboard.writeText(path)
              .then(() => toast(t["properties.copied"])).catch(() => toast(t["menu.clipboardFailed"], "error"))}><Copy size={15} /></Button>
          </>} />
      </div>
    </ObjectInfoDialog>
  );
}
