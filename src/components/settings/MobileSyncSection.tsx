import { useEffect, useState } from "react";
import { QrCode, Unlink } from "lucide-react";
import Badge from "../Badge";
import { useT } from "../../i18n";
import { useSettings } from "../../lib/settings";
import { useToast } from "../../lib/toast";
import type { MobileSyncPairing, MobileSyncStatus } from "../../shared/models";
import Button from "../Button";
import ConfirmDialog from "../ConfirmDialog";
import Modal from "../Modal";
import SelectButton from "../SelectButton";
import { SettingBlock, Toggle } from "./controls";

export default function MobileSyncSection() {
  const { t } = useT();
  const { values, set } = useSettings();
  const toast = useToast();
  const [status, setStatus] = useState<MobileSyncStatus | null>(null);
  const [preferredAddress, setPreferredAddress] = useState("");
  const [pairing, setPairing] = useState<MobileSyncPairing | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [busy, setBusy] = useState(false);
  const enabled = values.mobile_sync_enabled;
  const address = status?.addresses.includes(preferredAddress)
    ? preferredAddress
    : status?.addresses[0] ?? "";

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void window.desktop.getMobileSyncStatus().then((next) => {
        if (active) setStatus(next);
      }).catch(() => undefined);
    };
    refresh();
    const timer = enabled ? window.setInterval(refresh, 2500) : undefined;
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [enabled]);

  useEffect(() => {
    if (!pairing) return;
    const timer = window.setTimeout(() => setPairing(null), Math.max(0, pairing.expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [pairing]);

  const pair = async () => {
    setBusy(true);
    try {
      setPairing(await window.desktop.createMobilePairing(address));
    } catch {
      toast(t["settings.mobileSyncFailed"], "error");
    } finally {
      setBusy(false);
    }
  };

  const stateLabel = t[
    !enabled ? "settings.mobileSyncOff" :
      status?.failed ? "settings.mobileSyncUnavailable" :
      !status?.running ? "settings.mobileSyncStarting" :
      status.paired ? "settings.mobileSyncPaired" : "settings.mobileSyncUnpaired"
  ];
  const pairLabel = t[status?.paired ? "settings.mobileSyncReplace" : "settings.mobileSyncPair"];

  return (
    <>
      <SettingBlock anchor="mobile_sync_enabled"
        label={(
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span>{t["settings.mobileSync"]}</span>
              <Badge role="status">{stateLabel}</Badge>
            </div>
            <Toggle
              checked={enabled}
              onChange={(checked) => {
                if (!checked) setPairing(null);
                set("mobile_sync_enabled", checked);
              }}
              ariaLabel={t["settings.mobileSyncEnable"]}
            />
          </div>
        )}
        description={t["settings.mobileSyncDesc"]}
      >
        {enabled && status?.failed && <p className="text-caption text-danger">{t["settings.mobileSyncFailed"]}</p>}
        {(enabled && status?.running || status?.paired) && (
          <div className="flex flex-wrap items-center gap-2">
            {enabled && status?.running && address ? (
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <span className="shrink-0 text-caption text-muted">{t["settings.mobileSyncAddress"]}</span>
                <SelectButton value={address} onChange={setPreferredAddress} className="min-w-0 w-full"
                  ariaLabel={t["settings.mobileSyncAddress"]}
                  options={status.addresses.map((value) => ({ value, label: value }))} />
              </div>
            ) : (
              <p className="min-w-0 flex-1 text-caption text-muted">
                {enabled && status?.running ? t["settings.mobileSyncNoAddress"] : null}
              </p>
            )}
            <div className="flex shrink-0 items-center gap-0.5">
              {enabled && status?.running && (
                <Button size="icon-sm" variant="ghost" disabled={!address || busy} onClick={() => void pair()}
                  title={pairLabel} aria-label={pairLabel}>
                  <QrCode size={14} />
                </Button>
              )}
              {status?.paired && (
                <Button size="icon-sm" variant="ghost-danger" onClick={() => setConfirmRevoke(true)}
                  title={t["settings.mobileSyncRevoke"]} aria-label={t["settings.mobileSyncRevoke"]}>
                  <Unlink size={14} />
                </Button>
              )}
            </div>
          </div>
        )}
      </SettingBlock>
      <Modal
        open={Boolean(pairing)}
        title={t["settings.mobileSyncPair"]}
        onClose={() => setPairing(null)}
        footer={
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              if (!pairing) return;
              void navigator.clipboard.writeText(pairing.payload)
                .then(() => toast(t["settings.mobileSyncCopied"], "success"))
                .catch(() => toast(t["settings.mobileSyncFailed"], "error"));
            }}
          >
            {t["settings.mobileSyncCopy"]}
          </Button>
        }
      >
        <p className="text-body text-muted">{t["settings.mobileSyncScan"]}</p>
        <p className="mt-1 text-caption text-muted">{t["settings.mobileSyncFirewall"]}</p>
        {pairing && <img className="mx-auto mt-3 max-w-full" src={pairing.qr} alt={t["settings.mobileSyncPair"]} />}
      </Modal>
      <ConfirmDialog
        open={confirmRevoke}
        title={t["settings.mobileSyncRevoke"]}
        message={t["settings.mobileSyncRevokeConfirm"]}
        confirmLabel={t["settings.mobileSyncRevoke"]}
        onClose={() => setConfirmRevoke(false)}
        onConfirm={async () => {
          setStatus(await window.desktop.revokeMobilePairing());
          setPairing(null);
        }}
      />
    </>
  );
}
