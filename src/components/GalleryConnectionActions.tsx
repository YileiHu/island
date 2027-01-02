import type { ComponentType } from "react";
import type { useGalleryConnection } from "../lib/useGalleryConnection";
import Button from "./Button";

export default function GalleryConnectionActions({ connection, mode, actionButton: ActionButton }: {
  connection: ReturnType<typeof useGalleryConnection>;
  mode: "new" | "offline" | "switch";
  actionButton?: ComponentType<{ label: string; onClick: () => void; disabled: boolean; busy: boolean }>;
}) {
  const { pending, run, label } = connection;
  const actions = mode === "offline" ? ["reconnect", "relocate"] as const
    : mode === "switch" ? ["switchOpen", "switchCreate"] as const : ["create", "open"] as const;
  return <div className="flex flex-wrap items-center gap-2">
    {actions.map((action, i) => {
      const onClick = () => void run(action);
      const busy = pending === action;
      return ActionButton
        ? <ActionButton key={action} label={label(action)} onClick={onClick} disabled={!!pending} busy={busy} />
        : <Button key={action} variant={i ? "soft" : "primary"} disabled={!!pending}
            aria-busy={busy} onClick={onClick}>{label(action)}</Button>;
    })}
  </div>;
}
