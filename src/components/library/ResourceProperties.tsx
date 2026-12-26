import { documentAddress } from "../../lib/api";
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
import type { CatalogNode, CatalogRow, CatalogSource, GalleryFailure, GalleryAsset, GalleryCategory, MediaRef, PdfDocument, ResourceStat } from "../../shared/models";
import { useGalleryMaintenance } from "../../lib/useGalleryMaintenance";
import { useIssueDialogs, NO_SELECTION } from "./CatalogIssues";
import { useLibraryData, useRenamePdf } from "./LibraryDataProvider";
import { PropertyDialog, PropertyLabel } from "./ResourcePropertyFields";
import CollectionField from "../CollectionField";
import GalleryAssetEditor from "./GalleryAssetEditor";
import { ObjectFieldGrid, type Fact } from "../ObjectInfoDialog";
import Badge from "../Badge";
import Button from "../Button";
import Modal from "../Modal";
import TideLoader from "../TideLoader";
import { SettingBlock, SettingRow } from "../settings/controls";

export type ResourceTarget = FileTab | MediaRef;
type Library = ReturnType<typeof useLibraryData>;
interface FileInfo {
  tab: FileTab;
  stat: ResourceStat;
  nodes: CatalogNode[];
  owner: string;
  identity:string;
  revision:number;
  organizationRev:number;
  pdf?: PdfDocument;
}
type CatalogProblem = { source: CatalogSource; row: CatalogRow };
type MediaInfo = { issue?: GalleryFailure["reason"]; ref: MediaRef; asset: GalleryAsset; categories: GalleryCategory[]; session: string };

const matches = (a: string, b: string) => normalizePath(a) === normalizePath(b);

async function load(target: ResourceTarget, stores: Library): Promise<MediaInfo | FileInfo | CatalogProblem> {
  const api = window.desktop;
  if (target.kind === "media") {
    const { session, registration } = await api.gallery("status");
    if (!session || registration?.galleryId !== target.galleryId) throw Error("MEDIA_OFFLINE");
    const [{ asset, assetIssue }, { catalog }] = await Promise.all([
      api.galleryMedia(session, { op: "asset", id: target.assetId }),
      api.galleryMedia(session, { op: "catalog" }),
    ]);
    if (!asset || !catalog) throw Error("MEDIA_OFFLINE");
    return { ref: target, session, asset, issue: assetIssue ?? (asset.missing ? "io" : undefined), categories: catalog.categories };
  }
  const location = fileLocation(target);
  const { root, path } = location;
  const rel = toRelativePath(path, root);
  // Preserve main-process preparation and authorization. A failed stat may
  // still have a catalog record, but must never enable the editable form.
  const stat=await api.resourceStat(location).catch(()=>null);
  const source=(await api.catalogSummary()).find(s=>s.kind===target.kind && matches(s.root,root));
  if(!source)throw Error("INVALID_LIBRARY");
  const [row]=(await api.catalogList({repoId:source.repoId,relative:rel})).rows;
  if(!row)throw Error("RESOURCE_CONFLICT");
  if(row.availability!=="present") {
    if(source.state!=="ready")throw Error("INVALID_LIBRARY");
    return {source,row};
  }
  if(!stat)throw Error("RESOURCE_CONFLICT");
  const nodes=source.nodes;
  const pdf=target.kind==="pdf"?stores.pdf.documents.find(doc=>matches(doc.path,path)):undefined;
  return {tab:target,stat,pdf,nodes,owner:row.owner??"",identity:row.key.resourceId,
    revision:row.revision,organizationRev:source.organizationRev};
}

export default function ResourceProperties({ target, close }: { target: ResourceTarget; close: () => void }) {
  const stores = useLibraryData();
  const { t } = useT();
  const [info, setInfo] = useState<Awaited<ReturnType<typeof load>>>();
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
  if (!info && !failed) return <Modal open pending title={t["properties.open"]} onClose={close}>
    <TideLoader scene="dialog" />
  </Modal>;
  if (!info) return <Modal open size="lg" icon={PropertiesIcon} title={t["properties.open"]} onClose={close}>
    <p className="text-secondary">{t["properties.missing"]}</p>
  </Modal>;
  if ("row" in info) return <CatalogIssueProperties {...info} close={close} />;
  if ("asset" in info && info.issue) return <MediaIssueProperties info={info} issue={info.issue} close={close} />;
  return "asset" in info ? <GalleryAssetEditor media={info.ref} initial={info.asset} categories={info.categories} session={info.session} close={close} />
    : <FileProperties initial={info} close={close} />;
}

function CatalogIssueProperties({ source, row, close }: CatalogProblem & { close: () => void }) {
  const { dialogs, detail } = useIssueDialogs(source, row);
  useEffect(() => { if (!detail) close(); }, [detail, close]);
  return dialogs;
}

function MediaIssueProperties({ info, issue, close }: { info: MediaInfo; issue: GalleryFailure["reason"]; close: () => void }) {
  const { session, asset, categories, ref: media } = info;
  const category = categories.find(item => item.id === asset.collection);
  const { dialogs, showing } = useGalleryMaintenance(session, NO_SELECTION, {
    asset, issue, galleryId: media.galleryId, collectionName: category?.name, collectionColor: category?.color,
  });
  useEffect(() => { if (!showing) close(); }, [showing, close]);
  return dialogs;
}

function FileProperties({ initial, close }: { initial: FileInfo; close: () => void }) {
  const { t, lang } = useT();
  const toast = useToast();
  const { note, pdf, catalog } = useLibraryData();
  const { isDiaryRoot } = useObjectActions();
  const renamePdf = useRenamePdf();
  const { flushTab, updateDoc } = useWorkspace();
  const { tab, stat, pdf: doc } = initial;
  const { root, path } = fileLocation(tab);
  const [current, setCurrent] = useState(path);
  const filename = pathLeafName(current);
  const stem = filename.slice(0, filename.lastIndexOf("."));
  const [name, setName] = useState(stem);
  const [owner, setOwner] = useState(initial.owner);
  const [cover, setCover] = useState("");
  const api = window.desktop;
  const activeNote = matches(note.dataVaultPath, root);
  const dirty = name !== stem || owner !== initial.owner || !!cover;
  const reader = doc && getReaderState(doc.id);
  const time = (stamp: string) => new Date(stamp).toLocaleString(lang);
  const pages = doc?.pageCount || reader?.pages;
  const progress = reader && `${reader.page} / ${reader.pages}`;
  const highlights = progress ? [`${t["properties.progress"]} ${progress}`] : pages ? [`${t["properties.pages"]} ${pages}`] : [];
  const facts: Fact[] = [
    [t["properties.pages"], pages],
    [t["properties.progress"], progress],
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
        const oldRelPath = toRelativePath(current, root);
        const result = await api.renameNote(documentAddress(current), name);
        next = result.path;
        updateDoc(activeId, { title: result.title, path: next });
        if (activeNote) note.updateNotePaths(oldRelPath, toRelativePath(next, root));
        window.dispatchEvent(new Event("project-links:changed"));
      }
      setCurrent(next);
      setName(pathLeafName(next).slice(0, pathLeafName(next).lastIndexOf(".")));
    }
    const rel = toRelativePath(next, root);
    try {
      if(owner!==initial.owner) {
        const source=(await api.catalogSummary()).find(s=>s.kind===tab.kind && matches(s.root,root));
        if(!source || source.organizationRev!==initial.organizationRev)throw Error("STALE_MEMBERSHIP");
        const [row]=(await api.catalogList({repoId:source.repoId,relative:rel})).rows;
        if(!row || row.key.resourceId!==initial.identity || row.revision!==initial.revision+Number(next!==path))throw Error("RESOURCE_CONFLICT");
        const result=await api.catalogCommand({session:source.session,action:"move",operationId:crypto.randomUUID(),repoId:source.repoId,
          datasetId:source.datasetId,organizationRev:source.organizationRev,targets:[{id:initial.identity,revision:row.revision}],
          node:owner||undefined});
        if(!result.ok)throw Error("STALE_MEMBERSHIP");
        catalog.reload();
      }
      if (doc) {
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
  const target = tab.kind !== "pdf" && isDiaryRoot(root) ? undefined : fileTarget(
    tab.kind === "pdf" ? { ...tab, relPath: toRelativePath(current, root) } : { ...tab, path: current },
  );
  const collections = initial.nodes.filter(n => !n.parentId);
  const ownerNode = initial.nodes.find(n => n.id === owner);
  const selectedCollectionId = ownerNode ? ownerNode.parentId ?? ownerNode.id : "";
  const groups = selectedCollectionId ? initial.nodes.filter(n => n.parentId === selectedCollectionId) : [];
  const selectedGroupId = ownerNode?.parentId ? owner : "";
  return <PropertyDialog target={target} kind={tab.kind} filename={filename} file={{ ...stat, filePath: current }}
    reveal={() => (doc ? api.showPdfInFolder(doc.id) : api.showItemInFolder(current))}
    title={name} onTitle={setName} dirty={dirty} save={save} close={close} facts={facts} highlights={highlights}>
    <ObjectFieldGrid>
      <CollectionField label={t["properties.owner"]} emptyLabel={t["catalog.outside"]}
        value={selectedCollectionId} options={collections} onChange={setOwner} />
      {selectedCollectionId && groups.length > 0 && (
        <CollectionField label={t["catalog.group"]} emptyLabel={t["properties.none"]}
          value={selectedGroupId} options={groups} noteGroup={tab.kind === "note"}
          onChange={nextGroup => setOwner(nextGroup || selectedCollectionId)} />
      )}
    </ObjectFieldGrid>
    {doc && <SettingRow label={<PropertyLabel label={t["properties.cover"]} hint={coverHint} />}>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="xs" onClick={async () => {
          try {
            const token = await api.pickPdfCover(doc.id);
            if (token) setCover(token);
          } catch { toast(t["pdf.coverFailed"], "error"); }
        }}>{t["pdf.changeCover"]}</Button>
        {customCover && <Button variant="ghost" size="xs" onClick={() => setCover(doc.coverCustom ? "reset" : "")}>
          {t["properties.reset"]}
        </Button>}
      </div>
    </SettingRow>}
    {stat.tags && <SettingBlock label={t["properties.tags"]}>
      <div className="flex flex-wrap gap-1">
        {stat.tags.split(/\s+/).filter(Boolean).map(tag => <Badge key={tag} variant="outline" className="max-w-full"><span className="truncate" data-tooltip={tag}>{tag}</span></Badge>)}
      </div>
    </SettingBlock>}
  </PropertyDialog>;
}
