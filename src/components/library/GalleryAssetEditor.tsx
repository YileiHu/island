import { useState } from "react";
import { Star } from "lucide-react";
import { useT } from "../../i18n";
import { formatMediaTime } from "../../lib/mediaAccess";
import { mediaStem } from "../../lib/resourceName";
import type { GalleryAsset, GalleryCategory, MediaRef } from "../../shared/models";
import Button from "../Button";
import DateField from "../DateField";
import { Textarea } from "../Input";
import { ObjectFieldGrid } from "../ObjectInfoDialog";
import { SettingBlock } from "../settings/controls";
import { PropertyDialog, PropertyLabel } from "./ResourcePropertyFields";
import CollectionField from "../CollectionField";

function ratio(width: number, height: number) {
  let a = width, b = height;
  while (b) [a, b] = [b, a % b];
  return `${width / a}:${height / a}`;
}

export default function GalleryAssetEditor({ media, initial, categories, session, close }: {
  media: MediaRef; initial: GalleryAsset; categories: GalleryCategory[]; session: string; close: () => void;
}) {
  const { t, lang } = useT();
  const [asset, setAsset] = useState(initial);
  const dateSource = t[`gallery.source.${asset.source}`];
  const { filename, width, height, duration, original, missing } = initial;
  const pixels = width && height ? `${width} × ${height}` : "";
  const length = duration ? formatMediaTime(duration / 1000) : "";
  const suffix = filename.slice(filename.lastIndexOf("."));
  const name = mediaStem(asset);
  const submit = async () => {
    await window.desktop.galleryMedia(session, { op: "edit", asset });
    return true;
  };
  return <PropertyDialog target={{ ref: media }} kind={asset.kind} filename={filename} file={initial}
    reveal={() => window.desktop.galleryMedia(session, { op: "reveal", id: initial.id })} title={name} missing={missing}
    onTitle={title => setAsset({ ...asset, title: title + suffix })}
    close={close} dirty={JSON.stringify(asset) !== JSON.stringify(initial)} save={submit}
    actions={<Button variant="ghost" size="icon-sm" title={t[asset.starred ? "gallery.unstar" : "gallery.star"]}
      aria-pressed={asset.starred} onClick={() => setAsset({ ...asset, starred: !asset.starred })}>
      <Star size={16} className={asset.starred ? "text-[var(--accent-text)]" : ""} fill={asset.starred ? "currentColor" : "none"} />
    </Button>}
    highlights={[pixels, length].filter(Boolean)}
    facts={[
      [t["properties.original"], original !== filename ? original : null],
      [t["gallery.layout.pixels"], pixels],
      [t["properties.ratio"], width && height ? ratio(width, height) : null],
      [t["gallery.layout.duration"], length],
      [t["gallery.importedAt"], new Date(initial.importedAt).toLocaleString(lang)],
    ]}>
    <ObjectFieldGrid>
      <CollectionField label={t["properties.owner"]} emptyLabel={t["properties.none"]}
        value={asset.collection ?? ""} options={categories} onChange={value => setAsset({ ...asset, collection: value || null })} />
      <SettingBlock label={<PropertyLabel label={t["gallery.date"]} hint={dateSource} />}>
        <DateField value={asset.captured?.slice(0, 10) ?? ""} onChange={date => {
          const same = date === (initial.captured?.slice(0, 10) ?? "");
          setAsset({ ...asset, captured: date ? date + (initial.captured?.slice(10) ?? "") : null,
            source: same ? initial.source : date ? "manual" : "unknown" });
        }} />
      </SettingBlock>
    </ObjectFieldGrid>
    <SettingBlock label={t["gallery.description"]}>
      <Textarea className="block w-full" rows={3} placeholder={t["gallery.descriptionHint"]} maxLength={20000} value={asset.description}
        onChange={event => setAsset({ ...asset, description: event.target.value })} />
    </SettingBlock>
  </PropertyDialog>;
}
