import { createElement } from "react";
import { Columns3, ExternalLink, Info, Link2, TextCursorInput, type LucideIcon } from "lucide-react";
import type { Translation } from "../i18n/zh";
import type { ObjectKind, ObjectTarget } from "../shared/models";
import { formatObjectUri } from "../shared/objectUri";
import { fileRequest, objectRegistry, resolveTargetFile } from "./objects";

export type { ObjectTarget } from "../shared/models";
export { parseObjectUri } from "../shared/objectUri";
export const PropertiesIcon = Info;

export async function objectUri({ ref, hint }: ObjectTarget) {
  if (ref.kind === "media") {
    const media = await window.desktop.resolveMedia(ref);
    if (!media) throw Error("MEDIA_OFFLINE");
    return formatObjectUri(media.ref);
  }
  const id = "uid" in ref ? ref : await window.desktop.copyObjectLink(...fileRequest(ref, hint));
  if (!id) throw Error("LINK_MISSING");
  return formatObjectUri(id);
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

export function renameMenuItem(t: Translation, onClick: () => void) {
  return { label: t["menu.rename"], icon: menuIcon(TextCursorInput), onClick };
}

export function objectMenu(kind: ObjectKind, labels: { open: string; split: string; copy: string; properties: string },
  open: (other: boolean) => void, copy: () => void, canSplit: boolean) {
  return {
    navigation: [
      { commandId: "open", label: kind === "task" ? labels.properties : labels.open,
        icon: menuIcon(kind === "task" ? PropertiesIcon : ExternalLink), onClick: () => open(false) },
      ...(canSplit && objectRegistry[kind].split ? [{ label: labels.split, icon: menuIcon(Columns3), onClick: () => open(true) }] : []),
    ],
    links: [{ label: labels.copy, icon: menuIcon(Link2), onClick: copy }],
  };
}
