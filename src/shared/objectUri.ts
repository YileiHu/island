import type { ObjectLinkRef, ObjectRef, PortableFileObjectRef, RecordObjectRef } from "./models";

export function objectKey(ref: ObjectRef) {
  if (ref.kind === "media") return ["media", ref.galleryId, ref.assetId].join(":");
  return "uid" in ref ? ref.kind + ":" + ref.uid : [ref.kind, ref.rootId, ref.fileId].join(":");
}

export function parseObjectUri(text: string): ObjectLinkRef | null {
  const media = /^island:\/\/media\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\?v=2$/.exec(text);
  if (media) return { kind: "media", galleryId: media[1], assetId: media[2] };
  const file = /^island:\/\/(note|canvas|pdf)\/([a-f0-9]{64})\/([a-f0-9]{64})\?v=1$/.exec(text);
  if (file) return { kind: file[1], rootId: file[2], fileId: file[3] } as PortableFileObjectRef;
  const record = /^island:\/\/(capability|challenge|artifact|season|task)\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\?v=1$/.exec(text);
  return record ? { kind: record[1], uid: record[2] } as RecordObjectRef : null;
}

export function formatObjectUri(id: ObjectLinkRef) {
  if (id.kind === "media") return "island://media/" + id.galleryId + "/" + id.assetId + "?v=2";
  return "island://" + id.kind + "/" + ("uid" in id ? id.uid : id.rootId + "/" + id.fileId) + "?v=1";
}

