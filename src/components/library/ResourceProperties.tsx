import { useEffect, useRef, useState } from "react";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { canvasDocId, noteDocId, type FileTab } from "../../lib/workspace/types";
import { useObjectActions } from "../../lib/useObjectActions";
import { fileLocation, fileTarget } from "../../lib/objects";
import { PropertiesIcon } from "../../lib/objectLinks";
import { normalizePath, pathLeafName, toRelativePath } from "../../lib/paths";
import { renameCanvasFile } from "../../lib/canvas/rename";
import { getReaderState } from "../../lib/pdfReaderState";
import type { GalleryAsset, GalleryCategory, MediaRef, PdfDocument, ResourceStat } from "../../shared/models";
import { useLibraryData, useRenamePdf } from "./LibraryDataProvider";
import { OwnerField, PropertyDialog, PropertyLabel } from "./ResourcePropertyFields";
import GalleryAssetEditor from "./GalleryAssetEditor";
import { ObjectFieldGrid, type Fact } from "../ObjectInfoDialog";
import Badge from "../Badge";
import Button from "../Button";
import Modal from "../Modal";
import { SkeletonRows } from "../Skeleton";
import { SettingBlock, SettingRow, Toggle } from "../settings/controls";

export type ResourceTarget = FileTab | MediaRef;
type Library = ReturnType<typeof useLibraryData>;
type Owner = { id: string; name: string; color?: string; icon?: string };
interface FileInfo {
  tab: FileTab;
  stat: ResourceStat;
  options: Owner[];
  owner: string;
  pinned: boolean;
  pdf?: PdfDocument;
}
type MediaInfo = { ref: MediaRef; asset: GalleryAsset; categories: GalleryCategory[]; session: string };

const matches = (a: string, b: string) => normalizePath(a) === normalizePath(b);

async function load(target: ResourceTarget, stores: Library): Promise<MediaInfo | FileInfo> {
  const api = window.desktop;
  if (target.kind === "media") {
    const { session, registration } = await api.gallery("status");
    if (!session || registration?.galleryId !== target.galleryId) throw Error("MEDIA_OFFLINE");
    const [{ asset }, { catalog }] = await Promise.all([
      api.galleryMedia(session, { op: "asset", id: target.assetId }),
      api.galleryMedia(session, { op: "catalog" }),
    ]);
    if (!asset || !catalog) throw Error("MEDIA_OFFLINE");
    return { ref: target, session, asset, categories: catalog.categories };
  }
  const location = fileLocation(target);
  const { root, path } = location;
  const rel = toRelativePath(path, root);
  const owns = (paths: string[] = []) => paths.some(p => matches(p, rel));
  const stat = await api.resourceStat(location);
  const info = { tab: target, stat, pinned: false };
  if (target.kind === "pdf") {
    await stores.pdfCols.flushCollections();
    const pdf = stores.pdf.documents.find(doc => matches(doc.path, path));
    if (!pdf) throw Error("PDF_NOT_FOUND");
    const options = (await api.loadPdfCollections(root))?.collections ?? [];
    return { ...info, pdf, options, owner: options.find(c => owns(c.pdfPaths))?.id ?? "" };
  }
  if (target.kind === "canvas") {
    await stores.canvasGroups.flushCollections();
    const file = await api.loadCanvasGroups(root);
    const options = file?.groups ?? [];
    return { ...info, options, owner: options.find(c => owns(c.paths))?.id ?? "", pinned: owns(file?.pinned) };
  }
  await stores.note.flushCollections();
  const options = (await api.loadNoteCollections(root))?.collections ?? [];
  const owner = options.find(c => owns(c.notePaths) || c.groups?.some(g => owns(g.notePaths)))?.id ?? "";
  return { ...info, options, owner };
}

export default function ResourceProperties({ target, close }: { target: ResourceTarget; close: () => void }) {
  const stores = useLibraryData();
  const { t } = useT();
  const [info, setInfo] = useState<FileInfo | MediaInfo>();
  const [failed, setFailed] = useState(false);
  const source = useRef(stores);
  useEffect(() => {
    let active = true;
    let session: string | undefined;
    const off = target.kind === "media" ? window.desktop.onGalleryChanged(() => {
      void window.desktop.gallery("status").then(state => {
        if (active && (!state.session || state.session !== session)) close();
      }).catch(() => { if (active) close(); });
    }) : undefined;
    void load(target, source.current).then(result => {
      if ("session" in result) session = result.session;
      if (active) setInfo(result);
    })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; off?.(); };
  }, [target, close]);
  if (!info) return <Modal open size="lg" icon={PropertiesIcon} title={t["properties.open"]} onClose={close}>
    {failed ? <p className="text-secondary">{t["properties.missing"]}</p> : <SkeletonRows count={5} />}
  </Modal>;
  return "asset" in info ? <GalleryAssetEditor media={info.ref} initial={info.asset} categories={info.categories} session={info.session} close={close} />
    : <FileProperties initial={info} close={close} />;
}

function FileProperties({ initial, close }: { initial: FileInfo; close: () => void }) {
  const { t, lang } = useT();
  const toast = useToast();
  const { note, pdf, pdfCols, canvasGroups } = useLibraryData();
  const { isPrivateRoot } = useObjectActions();
  const renamePdf = useRenamePdf();
  const { flushTab, updateDoc } = useWorkspace();
  const { tab, stat, pdf: doc } = initial;
  const { root, path } = fileLocation(tab);
  const [current, setCurrent] = useState(path);
  const filename = pathLeafName(current);
  const stem = filename.slice(0, filename.lastIndexOf("."));
  const [name, setName] = useState(stem);
  const [owner, setOwner] = useState(initial.owner);
  const [pinned, setPinned] = useState(initial.pinned);
  const [cover, setCover] = useState("");
  const api = window.desktop;
  const activeNote = matches(note.dataVaultPath, root);
  const dirty = name !== stem || owner !== initial.owner || pinned !== initial.pinned || !!cover;
  const reader = doc && getReaderState(doc.id);
  const time = (stamp: string) => new Date(stamp).toLocaleString(lang);
  const facts: Fact[] = [
    [t["properties.pages"], doc?.pageCount || reader?.pages],
    [t["properties.progress"], reader && `${reader.page} / ${reader.pages}`],
    [t["properties.added"], doc && time(doc.addedAt)],
  ];

  async function save() {
    let next = current;
    if (tab.fileRef) {
      const live = await api.resolveFileObject({ kind: tab.kind, root, path: current }, tab.fileRef);
      if (!live || !matches(live.path, current)) throw Error("RESOURCE_CONFLICT");
    }
    if (name !== stem) {
      const activeId = tab.kind === "canvas" ? canvasDocId(current) : tab.kind === "note" ? noteDocId(current) : tab.id;
      if (!await flushTab(activeId)) return false;
      if (tab.kind === "pdf" && doc) {
        const result = await renamePdf({ ...doc, path: current, relPath: toRelativePath(current, root) }, name);
        next = result.path;
      } else if (tab.kind === "canvas") {
        const result = await renameCanvasFile(root, current, name);
        next = result.path;
        updateDoc(activeId, { title: result.title, path: next });
      } else {
        const result = await api.renameNote(root, current, name);
        next = result.path;
        updateDoc(activeId, { title: result.title, path: next });
        window.dispatchEvent(new Event("project-links:changed"));
      }
      setCurrent(next);
      setName(pathLeafName(next).slice(0, pathLeafName(next).lastIndexOf(".")));
    }
    const rel = toRelativePath(next, root);
    const remove = (paths: string[]) => paths.filter(p => !matches(p, rel));
    const assign = (paths: string[], id: string) => id === owner ? [...remove(paths), rel] : remove(paths);
    const check = (options: Owner[]) => {
      if (owner && !options.some(item => item.id === owner)) throw Error("MISSING_CATEGORY");
    };
    try {
      if (tab.kind === "note") {
        const file = await api.loadNoteCollections(root);
        const options = file?.collections ?? [];
        if (owner !== initial.owner) {
          check(options);
          const collections = options.map(c => ({ ...c, notePaths: assign(c.notePaths, c.id),
            groups: c.groups?.map(g => ({ ...g, notePaths: remove(g.notePaths) })) }));
          await api.saveNoteCollections(root, { version: 1, collections });
          if (activeNote) note.setCollections(collections);
        } else if (activeNote) note.setCollections(options);
      } else if (tab.kind === "canvas") {
        await canvasGroups.flushCollections();
        const file = await api.loadCanvasGroups(root) ?? { version: 1, groups: [], paths: [] };
        check(file.groups);
        if (owner !== initial.owner) file.groups = file.groups.map(g => ({ ...g, paths: assign(g.paths, g.id) }));
        if (pinned !== initial.pinned) file.pinned = [...remove(file.pinned ?? []), ...(pinned ? [rel] : [])];
        if (owner !== initial.owner || pinned !== initial.pinned) await api.saveCanvasGroups(root, file);
        canvasGroups.syncProperties(file);
      } else if (doc) {
        const file = await api.loadPdfCollections(root);
        let collections = file?.collections ?? [];
        if (owner !== initial.owner) {
          check(collections);
          collections = collections.map(c => ({ ...c, pdfPaths: assign(c.pdfPaths, c.id) }));
          await api.savePdfCollections(root, { version: 1, collections });
        }
        pdfCols.setCollections(collections);
        if (cover === "reset") await api.resetPdfCover(doc.id);
        else if (cover && !await api.choosePdfCover(doc.id, cover)) throw Error("INVALID_COVER");
      }
      return true;
    } catch (error) {
      if (next !== current) throw Error("PARTIAL_SAVE");
      throw error;
    } finally {
      if (tab.kind === "pdf") void pdf.reload();
      if (tab.kind === "note") {
        if (activeNote) void note.loadNotes();
        else note.invalidateInactive(root);
      }
    }
  }

  const customCover = cover !== "reset" && !!(cover || doc?.coverCustom);
  const coverHint = !customCover ? t["properties.auto"] : cover ? t["properties.selected"] : t["properties.custom"];
  const target = tab.kind !== "pdf" && isPrivateRoot(root) ? undefined : fileTarget(
    tab.kind === "pdf" ? { ...tab, relPath: toRelativePath(current, root) } : { ...tab, path: current },
  );
  return <PropertyDialog target={target} kind={tab.kind} filename={filename} file={{ ...stat, filePath: current }}
    reveal={() => (doc ? api.showPdfInFolder(doc.id) : api.showItemInFolder(current))}
    title={name} onTitle={setName} dirty={dirty} save={save} close={close} facts={facts}>
    <ObjectFieldGrid>
      <OwnerField value={owner} options={initial.options} change={setOwner} group={tab.kind === "canvas"} />
      {doc && <SettingBlock label={<PropertyLabel label={t["properties.cover"]} hint={coverHint} />}>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={async () => {
            try {
              const token = await api.pickPdfCover(doc.id);
              if (token) setCover(token);
            } catch { toast(t["pdf.coverFailed"], "error"); }
          }}>{t["pdf.changeCover"]}</Button>
          {customCover && <Button variant="ghost" size="sm" onClick={() => setCover(doc.coverCustom ? "reset" : "")}>
            {t["properties.reset"]}
          </Button>}
        </div>
      </SettingBlock>}
    </ObjectFieldGrid>
    {stat.tags && <SettingBlock label={t["properties.tags"]}>
      <div className="flex flex-wrap gap-1">
        {stat.tags.split(/\s+/).filter(Boolean).map(tag => <Badge key={tag} variant="outline" className="max-w-full"><span className="truncate" data-tooltip={tag}>{tag}</span></Badge>)}
      </div>
    </SettingBlock>}
    {tab.kind === "canvas" && <SettingRow label={t["canvas.pinned"]}>
      <Toggle checked={pinned} onChange={setPinned} />
    </SettingRow>}
  </PropertyDialog>;
}
