import { ArrowLeftRight, Unplug } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "../../i18n";
import { useGalleryConnection } from "../../lib/useGalleryConnection";
import type { GalleryState } from "../../shared/models";
import Badge from "../Badge";
import Button from "../Button";
import ConfirmDialog from "../ConfirmDialog";
import GalleryConnectionActions from "../GalleryConnectionActions";
import { GalleryVerification } from "../GalleryTask";
import Modal from "../Modal";
import { SkeletonRows } from "../Skeleton";
import { BackupGuide, DirectoryActions } from "./StorageOverview";
import { FolderPathField, SettingBlock, SettingRow } from "./controls";

export function useGallerySettings(visible: boolean) {
  const { t } = useT();
  const [state, setState] = useState<GalleryState>();
  const [dialog, setDialog] = useState<"switch" | "disconnect">();
  const [taskBusy, setTaskBusy] = useState(false);
  const connection = useGalleryConnection(setState);
  const { pending, run, label } = connection;
  const { registration, issue, session } = state ?? {};
  const blocked = !!pending || !!state?.taskActive || taskBusy;

  useEffect(() => {
    if (!visible || pending) return;
    let alive = true;
    let checking = false;
    const refresh = async () => {
      if (checking) return;
      checking = true;
      try {
        const next = await window.desktop.gallery("status");
        if (alive) setState(next);
      } catch {
        if (alive) setState({ connected: false, registration: null, issue: "access" });
      } finally { checking = false; }
    };
    void refresh();
    const timer = session ? window.setInterval(refresh, 5000) : undefined;
    const off = window.desktop.onGalleryChanged(refresh);
    const offHealth = window.desktop.onGalleryHealth(refresh);
    window.addEventListener("focus", refresh);
    return () => {
      alive = false;
      off();
      offHealth();
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [visible, pending, session, taskBusy]);

  useEffect(() => {
    setDialog(undefined);
    setTaskBusy(false);
  }, [session]);

  const disconnect = <Button variant="ghost-danger" size="icon-sm" disabled={blocked}
    title={label("disconnect")} aria-label={label("disconnect")} onClick={() => setDialog("disconnect")}>
    <Unplug size={15} />
  </Button>;
  const issueColor = issue === "taskBusy" ? "text-secondary" : "text-danger";
  const error = issue && <p role="alert" className={`text-control ${issueColor}`}>{t[`gallery.${issue}`]}</p>;
  const location = <div id="settings-gallery" className="scroll-mt-8">
    {!state ? <SkeletonRows count={1} /> : <>
      {registration ? <SettingBlock label={t["gallery.location"]} description={t["gallery.independent"]}>
        <FolderPathField value={registration.root} placeholder=""
          status={<Badge role="status">{session ? t["gallery.online"] : t["gallery.disconnected"]}</Badge>}
          actions={<>
            <DirectoryActions root={registration.root} offline={!session} />
            {session && <Button variant="ghost" size="icon-sm" disabled={blocked}
              title={t["gallery.switch"]} aria-label={t["gallery.switch"]} onClick={() => setDialog("switch")}>
              <ArrowLeftRight size={15} />
            </Button>}
            {disconnect}
          </>} />
        {!session && <SettingRow label={t["gallery.restore"]} description={issue && <span role="alert" className={issueColor}>{t[`gallery.${issue}`]}</span>}>
          <GalleryConnectionActions connection={connection} mode="offline" />
        </SettingRow>}
      </SettingBlock> : issue === "registration" ?
        <SettingRow label={t["gallery.connection"]} description={error}>{disconnect}</SettingRow> : <>
        <SettingRow label={t["gallery.location"]} description={t["gallery.intro"]}>
          <GalleryConnectionActions connection={connection} mode="new" />
        </SettingRow>
        {error}
      </>}
      <BackupGuide text={t["gallery.guide"]} />
    </>}
    {dialog === "switch" && session && <Modal open size="sm" title={t["gallery.switch"]}
      onClose={() => { if (!pending) setDialog(undefined); }}>
      <SettingBlock label={t["gallery.choose"]} description={t["gallery.switchHint"]}>
        <GalleryConnectionActions connection={connection} mode="switch" />
      </SettingBlock>
    </Modal>}
    <ConfirmDialog open={dialog === "disconnect"} title={t["gallery.disconnectTitle"]}
      message={t["gallery.disconnectConfirm"]} confirmLabel={t["gallery.disconnect"]}
      onConfirm={() => run("disconnect")} onClose={() => setDialog(undefined)} />
  </div>;
  const verification = state && session && <GalleryVerification key={session} state={state}
    session={session} disabled={!!pending} onBusy={setTaskBusy} />;
  return { location, verification };
}
