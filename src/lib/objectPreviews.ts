import { documentAddress } from "./api";
import type { PortableFileObjectRef, ResolvedFileObject } from "../shared/models";
import { formatObjectUri, objectKey } from "../shared/objectUri";
import { excerptOf } from "./objectMarkdown";
import { sharePending } from "./pendingRequests";

const links = new Map<string, Promise<ResolvedFileObject | null>>();
const excerpts = new Map<string, Promise<string>>();

export function clearPreviewRequests() {
  links.clear();
  excerpts.clear();
}

export function followPreviewLink(scope: string, ref: PortableFileObjectRef) {
  return sharePending(links, JSON.stringify([scope, formatObjectUri(ref)]), () =>
    window.desktop.followObjectLink(ref));
}

export function loadNoteExcerpt(scope: string, file: ResolvedFileObject) {
  const key = JSON.stringify([scope, objectKey(file.ref), file.path]);
  return sharePending(excerpts, key, async () => excerptOf((await window.desktop.readNote(documentAddress(file.path))).content));
}
