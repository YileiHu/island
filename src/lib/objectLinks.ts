import { createElement } from "react";
import { Columns3, ExternalLink, Link2, type LucideIcon } from "lucide-react";
import type { ObjectKind, ObjectTarget } from "../shared/models";
import { formatObjectUri } from "../shared/objectUri";
import { fileRequest, objectRegistry } from "./objects";

export type { ObjectTarget } from "../shared/models";
export { parseObjectUri } from "../shared/objectUri";

export async function objectUri({ ref, hint }: ObjectTarget) {
  const id = "uid" in ref ? ref : await window.desktop.copyObjectLink(...fileRequest(ref, hint));
  if (!id) throw Error("LINK_MISSING");
  return formatObjectUri(id);
}

export async function resolveTargetFile({ ref, hint }: ObjectTarget) {
  if ("uid" in ref) return null;
  return window.desktop.resolveFileObject(...fileRequest(ref, hint));
}

// Do not serialize paths or accept a forged payload. Only the originating
// renderer owns this short-lived token. Drop handlers revalidate the target.
const OBJECT_MIME = "application/x-island-object-v1";
let drag: { token: string; target: ObjectTarget; expires: number } | undefined;
export function clearObjectDrag() { drag = undefined; }
export function startObjectDrag(data: DataTransfer, target: ObjectTarget, title: string) {
  const token = crypto.randomUUID();
  drag = { token, target, expires: Date.now() + 60_000 };
  if ("path" in target.ref) {
    void resolveTargetFile(target).catch(() => null).then(file => {
      if (drag?.token !== token) return;
      if (!file) clearObjectDrag();
      else drag.target = { ref: file.ref, hint: file };
    });
  }
  data.effectAllowed = "copy";
  data.setData(OBJECT_MIME, drag.token);
  data.setData("text/plain", title);
  window.addEventListener("dragend", clearObjectDrag, { once: true });
}
export function draggedObject(data: DataTransfer, drop = false) {
  if (!drag || drag.expires < Date.now() || !data.types.includes(OBJECT_MIME) || (drop && data.getData(OBJECT_MIME) !== drag.token)) return;
  const target = drag.target;
  if (drop) clearObjectDrag();
  return target;
}

export const menuIcon = (Icon: LucideIcon) => createElement(Icon, { size: 14 });

export function objectMenu(kind: ObjectKind, labels: { open: string; split: string; copy: string },
  open: (other: boolean) => void, copy: () => void, canSplit: boolean) {
  return {
    navigation: [
      { commandId: "open", label: labels.open, icon: menuIcon(ExternalLink), onClick: () => open(false) },
      ...(canSplit && objectRegistry[kind].split ? [{ label: labels.split, icon: menuIcon(Columns3), onClick: () => open(true) }] : []),
    ],
    links: [{ label: labels.copy, icon: menuIcon(Link2), onClick: copy }],
  };
}
