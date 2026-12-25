import { createCanvasParser } from "../../lib/canvas/parseCache";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CanvasFile } from "../../shared/models";
import { createCanvasDoc, serializeCanvas } from "../../lib/canvas/model";
import {
  CANVAS_CHANGED_EVENT,
  CANVAS_SAVED_EVENT,
  type CanvasSavedDetail,
  notifyCanvasChanged,
  type CanvasChangeDetail,
} from "../../lib/canvas/events";
import { normalizePath } from "../../lib/workspace/types";

export { notifyCanvasChanged } from "../../lib/canvas/events";
export type { CanvasChangeDetail } from "../../lib/canvas/events";

export function useCanvasLibrary(vaultPath: string) {
  const [files, setFiles] = useState<CanvasFile[]>([]);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const requestRef = useRef(0);
  const [parser] = useState(createCanvasParser);
  useEffect(() => {
    const unsubscribe = window.desktop.onVaultPrivacyChanged(parser.clear);
    window.addEventListener("vaults-changed", parser.clear);
    return () => {
      unsubscribe();
      window.removeEventListener("vaults-changed", parser.clear);
      parser.clear();
    };
  }, [parser]);

  const refresh = useCallback(async () => {
    const request = ++requestRef.current;
    if (!vaultPath) {
      setFiles([]);
      setLoaded(true);
      return;
    }
    setFailed(false);
    try {
      const next = await window.desktop.listCanvases(vaultPath);
      if (request === requestRef.current) {
        setFailed(false);
        setFiles(next);
        setLoaded(true);
      }
    } catch {
      if (request === requestRef.current) {
        setFailed(true);
        setLoaded(true);
      }
    }
  }, [vaultPath]);

  useEffect(() => {
    setLoaded(false);
    void refresh();
    return ()=>{requestRef.current++;};
  }, [refresh]);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<CanvasChangeDetail>).detail;
      if (!detail?.vaultPath || !vaultPath) return;
      if (normalizePath(detail.vaultPath) === normalizePath(vaultPath)) void refresh();
    };
    const saved = (event: Event) => {
      const detail = (event as CustomEvent<CanvasSavedDetail>).detail;
      if (!vaultPath || normalizePath(detail.vaultPath) !== normalizePath(vaultPath)) return;
      const key = normalizePath(detail.canvasPath);
      setFiles((current) => current.map((file) => normalizePath(file.path) === key
        ? { ...file, modifiedAt: detail.modifiedAt } : file));
    };
    window.addEventListener(CANVAS_CHANGED_EVENT, handler);
    window.addEventListener(CANVAS_SAVED_EVENT, saved);
    return () => {
      window.removeEventListener(CANVAS_CHANGED_EVENT, handler);
      window.removeEventListener(CANVAS_SAVED_EVENT, saved);
    };
  }, [refresh, vaultPath]);

  const create = useCallback(async (title: string) => {
    const file = await window.desktop.createCanvas(vaultPath, title, serializeCanvas(createCanvasDoc()));
    notifyCanvasChanged(vaultPath, { created: file.path });
    return file;
  }, [vaultPath]);

  const remove = useCallback(async (file: CanvasFile & {trashStamp:string}) => {
    const result=await window.desktop.trashFile(file.path,file.trashStamp);
    if(!result.success)throw Error(result.error || "TRASH_FAILED");
    notifyCanvasChanged(vaultPath, { deleted: file.path });
  }, [vaultPath]);

  const removeMany=useCallback(async (targets:(CanvasFile & {trashStamp:string})[])=>{
    const result=await window.desktop.trashFiles(targets.map(file=>file.path),targets.map(file=>file.trashStamp));
    const succeeded=new Set<string>();
    for(const row of result.results)if(row.success)succeeded.add(row.path);
    if(succeeded.size)notifyCanvasChanged(vaultPath);
    return targets.filter(file=>succeeded.has(file.path));
  },[vaultPath]);

  return { files, failed, loaded, refresh, create, remove, removeMany, parse: parser.parse };
}
