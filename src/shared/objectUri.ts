import type { FileObjectRef, ObjectRef } from "./models";

export function objectKey(ref: ObjectRef) {
  return "uid" in ref ? ref.kind + ":" + ref.uid : [ref.kind, ref.rootId, ref.fileId].join(":");
}

export function parseObjectUri(text: string): ObjectRef | null {
  const file = /^island:\/\/(note|canvas|pdf)\/([a-f0-9]{64})\/([a-f0-9]{64})\?v=1$/.exec(text);
  if (file) return { kind: file[1] as FileObjectRef["kind"], rootId: file[2], fileId: file[3] };
  const record = /^island:\/\/(capability|challenge|artifact|season|task)\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\?v=1$/.exec(text);
  return record ? { kind: record[1], uid: record[2] } as ObjectRef : null;
}

export function formatObjectUri(id: ObjectRef) {
  return "island://" + id.kind + "/" + ("uid" in id ? id.uid : id.rootId + "/" + id.fileId) + "?v=1";
}

