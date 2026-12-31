import { writeReference } from "../components/editor/embedBlockModel";
import { useContext, useLayoutEffect, useRef, useState } from "react";
import { holdContainerDrafts } from "../components/editor/containers/bind";
import type { EditorView } from "@codemirror/view";
import type { Text } from "@codemirror/state";
import { ObjectActions } from "./useObjectActions";
import type { ObjectTarget } from "./objectLinks";
import { referenceSource } from "./objectMarkdown";
import { parseObjectUri } from "../shared/objectUri";
import type { InsertContent } from "../components/editor/insertContent";
import { useT } from "../i18n";
import { useToast } from "./toast";

interface Trigger { view: EditorView; doc: Text; from: number; to: number; embed: boolean }

// CM extensions outlive a render. Always consult the latest permissions and catalog.
export function useMarkdownObjects(allowed: boolean) {
  const actions = useContext(ObjectActions);
  const enabled = allowed && !!actions;
  const current = useRef({ actions, enabled });
  current.current = { actions, enabled };
  const [trigger, setTrigger] = useState<Trigger>();
  useLayoutEffect(() => {
    if (enabled && trigger) return holdContainerDrafts(trigger.view.dom);
  }, [enabled, trigger]);
  const { t } = useT();
  const toast = useToast();
  function follow(uri: string) {
    if (current.current.enabled) void current.current.actions?.openTarget(uri);
    else toast(t["global.missing"], "error");
  }
  async function onObjectLink(source: string | ObjectTarget, alias: string) {
    if (!current.current.enabled) return;
    const uri = typeof source === "string" ? source : await current.current.actions?.link(source);
    if (!uri || (typeof source === "string" && !await current.current.actions?.lookup(uri)) || !current.current.enabled) return;
    return referenceSource(uri, parseObjectUri(uri)?.kind === "media" && !alias ? "preview" : "inline", alias);
  }
  function onQuickReference(view: EditorView, from: number, to: number, embed: boolean) {
    if (current.current.enabled) setTrigger({ view, doc: view.state.doc, from, to, embed });
  }
  const quick = enabled && trigger && {
    allowObjects: true,
    initialKind: "object",
    initialDisplay: trigger.embed ? "preview" : "inline",
    onClose: () => {
      setTrigger(undefined);
      if (trigger.view.dom.isConnected) trigger.view.focus();
    },
    onInsert: (item: InsertContent) => {
      const { view, doc, from, to } = trigger;
      if (item.kind !== "object" || !current.current.enabled || !view.dom.isConnected || view.state.doc !== doc) {
        toast(t["insert.positionUnavailable"], "error");
        return;
      }
      writeReference(view, from, to, item.syntax);
    },
  } as const;
  return { enabled, follow, quick, hooks: enabled ? { onObjectLink, onQuickReference } : {} };
}
