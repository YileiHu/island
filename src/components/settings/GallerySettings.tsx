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
import { FolderPathField, SectionHeader, SettingBlock, SettingRow } from "./controls";

export default function GallerySettings() {
  const { t } = useT();
  const [state, setState] = useState<GalleryState>();
  const [dialog, setDialog] = useState<"switch" | "disconnect">();
  const [taskBusy, setTaskBusy] = useState(false);
  const connection = useGalleryConnection(setState);
  const { pending, run, label } = connection;
  const { registration, issue, session } = state ?? {};
  const blocked = !!pending || !!state?.taskActive || taskBusy;

  useEffect(() => {
    if (pending) return;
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
    window.addEventListener("focus", refresh);
    return () => {
      alive = false;
      off();
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [pending, session, taskBusy]);

  useEffect(() => {
    setDialog(undefined);
    setTaskBusy(false);
  }, [session]);

  const error = issue && <p role="alert" className="text-control text-secondary">{t[`gallery.${issue}`]}</p>;
  return <div id="settings-gallery" className="mt-10 scroll-mt-8">
    <SectionHeader title={t["gallery.library"]} />
    {!state ? <SkeletonRows count={1} /> : <>
      {registration ? <SettingBlock label={t["gallery.location"]} description={t["gallery.independent"]}>
        <FolderPathField value={registration.root} placeholder=""
          status={<Badge role="status">{session ? t["gallery.online"] : t["gallery.disconnected"]}</Badge>}
          actions={<DirectoryActions root={registration.root} compact offline={!session} />} />
        {!session && <SettingRow label={t["gallery.restore"]} description={issue && <span role="alert">{t[`gallery.${issue}`]}</span>}>
          <GalleryConnectionActions connection={connection} mode="offline" />
        </SettingRow>}
      </SettingBlock> : issue === "registration" ? error : <>
        <SettingRow label={t["gallery.location"]} description={t["gallery.intro"]}>
          <GalleryConnectionActions connection={connection} mode="new" />
        </SettingRow>
        {error}
      </>}
      {session && <GalleryVerification key={session} session={session} disabled={!!pending} onBusy={setTaskBusy} />}
      {(registration || issue === "registration") &&
        <SettingRow label={t["gallery.connection"]} description={t["gallery.disconnectHint"]}>
          <div className="flex flex-wrap items-center gap-2">
            {session && <Button variant="soft" disabled={blocked} onClick={() => setDialog("switch")}>{t["gallery.switch"]}</Button>}
            <Button variant="ghost-danger" disabled={blocked} onClick={() => setDialog("disconnect")}>{label("disconnect")}</Button>
          </div>
        </SettingRow>}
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
}
