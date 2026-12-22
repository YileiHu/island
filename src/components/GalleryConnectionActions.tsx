import type { useGalleryConnection } from "../lib/useGalleryConnection";
import Button from "./Button";

export default function GalleryConnectionActions({ connection, mode }: {
  connection: ReturnType<typeof useGalleryConnection>;
  mode: "new" | "offline" | "switch";
}) {
  const { pending, run, label } = connection;
  const actions = mode === "offline" ? ["reconnect", "relocate"] as const
    : mode === "switch" ? ["switchOpen", "switchCreate"] as const : ["create", "open"] as const;
  return <div className="flex flex-wrap items-center gap-2">
    {actions.map((action, i) => <Button key={action} variant={i ? "soft" : "primary"} disabled={!!pending}
      aria-busy={pending === action} onClick={() => void run(action)}>{label(action)}</Button>)}
  </div>;
}
