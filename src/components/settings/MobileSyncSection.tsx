import { useCallback, useEffect, useRef, useState } from "react";
import { Check, CircleHelp, Copy, RefreshCw, Unlink } from "lucide-react";
import { useT } from "../../i18n";
import { useDiaryVault } from "../../lib/diaryVault";
import { useSettings } from "../../lib/settings";
import { useToast } from "../../lib/toast";
import type { MobileSyncStatus } from "../../shared/models";
import Badge from "../Badge";
import Button from "../Button";
import ConfirmDialog from "../ConfirmDialog";
import Modal from "../Modal";
import SelectButton from "../SelectButton";
import { SkeletonRows } from "../Skeleton";
import Spinner from "../Spinner";
import MobilePairingDialog from "./MobilePairingDialog";
import { SectionHeader, SettingAction, SettingRow, Toggle } from "./controls";

function useMobileSyncStatus(visible: boolean, enabled: boolean, inviting: boolean) {
  const [status, setStatus] = useState<MobileSyncStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const version = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++version.current;
    try {
      const next = await window.desktop.getMobileSyncStatus();
      if (version.current !== request) return;
      setStatus(next);
      setFailed(false);
    } catch {
      if (version.current === request) setFailed(true);
    } finally {
      if (version.current === request) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    void refresh();
    const timer = enabled ? window.setInterval(refresh, inviting ? 1000 : 3000) : undefined;
    window.addEventListener("focus", refresh);
    window.addEventListener("settings-saved", refresh);
    return () => {
      version.current++;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("settings-saved", refresh);
    };
  }, [visible, enabled, inviting, refresh]);

  return {
    status, failed, refreshing,
    refresh: () => { setRefreshing(true); void refresh(); },
    revoke: async () => {
      const next = await window.desktop.revokeMobilePairing();
      version.current++;
      setStatus(next);
      setFailed(false);
      setRefreshing(false);
    },
  };
}

function SyncContent({ onDiarySettings }: { onDiarySettings: () => void }) {
  const { t } = useT();
  const { values, set } = useSettings();
  const diary = useDiaryVault();
  const diaryHint = diary.keyMissing ? "settings.diaryHintKeyMissing"
    : diary.vaultMissing ? "settings.diaryHintMissing"
    : diary.notPrivate ? "settings.mobileSyncDiarySetup"
    : diary.locked ? "settings.mobileSyncDiaryLocked"
    : diary.diaryReady ? "settings.mobileSyncDiaryReady" : "settings.folderUnavailable";
  return (
    <section className="mt-10">
      <SectionHeader title={t["settings.mobileSyncContent"]} description={t["settings.mobileSyncContentDesc"]} />
      <div className="space-y-3">
        <SettingRow anchor="mobile_sync_artwork" label={t["settings.mobileSyncArtwork"]}
          description={t["settings.mobileSyncArtworkDesc"]}>
          <SelectButton keyboard value={values.mobile_sync_artwork} ariaLabel={t["settings.mobileSyncArtwork"]}
            options={[
              { value: "all", label: t["settings.mobileSyncAllImages"] },
              { value: "cover", label: t["settings.mobileSyncCovers"] },
              { value: "none", label: t["settings.mobileSyncNoImages"] },
            ]}
            onChange={value => set("mobile_sync_artwork", value as typeof values.mobile_sync_artwork)} />
        </SettingRow>
        {diary.settingsReady ? (
          <SettingRow anchor="mobile-diary" label={t["settings.mobileSyncDiary"]} description={t[diaryHint]}>
            {diary.locked ? (
              <SettingAction label={t["private.unlockTitle"]} onClick={() => diary.vaultLock.requestUnlock(diary.vaultPath)} />
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {diary.diaryReady && <Badge><Check size={12} />{t["settings.diaryStatusPrivate"]}</Badge>}
                <SettingAction label={t["settings.mobileSyncDiarySettings"]} onClick={onDiarySettings} />
              </div>
            )}
          </SettingRow>
        ) : <SkeletonRows count={1} />}
      </div>
    </section>
  );
}

export default function MobileSyncSection({ visible, onDiarySettings }: {
  visible: boolean;
  onDiarySettings: () => void;
}) {
  const { t, lang } = useT();
  const { values, set } = useSettings();
  const toast = useToast();
  const [target, setTarget] = useState<{ address: string; replacing: boolean } | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [help, setHelp] = useState(false);
  const enabled = values.mobile_sync_enabled;
  const sync = useMobileSyncStatus(visible, enabled, !!target);
  const { status } = sync;
  const preferred = values.mobile_sync_address;
  const addresses = status?.addresses ?? [];
  const automatic = addresses[0]?.address;
  const missing = !!preferred && !addresses.some(entry => entry.address === preferred);
  const address = missing ? "" : preferred || automatic || "";
  const running = enabled && status?.running && !status.failed;
  const closeInvitation = useCallback(() => setTarget(null), []);

  // The QR code always refers to the original interface, even if auto-selection changes.
  useEffect(() => {
    if (!target) return;
    if (!visible || !running) closeInvitation();
    else if (!status?.addresses.some(entry => entry.address === target.address)) {
      closeInvitation();
      toast(t["settings.mobileSyncAddressGone"].replace("{ip}", target.address), "error");
    }
  }, [target, visible, running, status, closeInvitation, t, toast]);

  const stateLabel = t[
    sync.failed ? "settings.mobileSyncUnavailable" :
    !enabled ? "settings.mobileSyncOff" :
    status?.failed ? "settings.mobileSyncUnavailable" :
    !running ? "settings.mobileSyncStarting" :
    !automatic ? "settings.mobileSyncOffline" : "settings.mobileSyncReady"
  ];
  const problem = sync.failed ? t["settings.mobileSyncReadFailed"]
    : enabled && status?.failed ? t["settings.mobileSyncFailed"].replace("{port}", String(status.port)) : null;
  const addressHint = !automatic ? t["settings.mobileSyncNoAddress"]
    : missing ? t["settings.mobileSyncAddressGone"].replace("{ip}", preferred)
    : t[status?.paired ? "settings.mobileSyncMove" : "settings.mobileSyncAddressHint"];
  const pairHint = !enabled ? t[status?.paired ? "settings.mobileSyncPaused" : "settings.mobileSyncOffHint"]
    : !running || sync.failed ? t["settings.mobileSyncServiceHint"]
    : !status?.paired ? t["settings.mobileSyncPairHint"]
    : status.lastContact ? t["settings.mobileSyncLastContact"]
      .replace("{time}", new Date(status.lastContact.at).toLocaleString(lang)).replace("{ip}", status.lastContact.address)
    : t["settings.mobileSyncWaiting"];

  const copy = async (value: string, message: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast(message, "success");
    } catch {
      toast(t["blockCode.copyFailed"], "error");
    }
  };

  return (
    <>
      <section>
        <SectionHeader title={t["settings.mobileSync"]} count={<Badge role="status">{stateLabel}</Badge>}
          actions={<>
            <Button variant="ghost" size="icon-xs" title={t["settings.mobileSyncHelp"]} onClick={() => setHelp(true)}>
              <CircleHelp size={14} />
            </Button>
            <Button variant="ghost" size="icon-xs" title={t["settings.mobileSyncRefresh"]}
              disabled={sync.refreshing} onClick={sync.refresh}>
              {sync.refreshing ? <Spinner /> : <RefreshCw size={14} />}
            </Button>
          </>} />
        <div className="space-y-3">
          <SettingRow anchor="mobile_sync_enabled" label={t["settings.mobileSyncEnable"]}
            description={problem ? <span role="alert" className="text-danger">{problem}</span> : t["settings.mobileSyncDesc"]}>
            <div className="flex items-center gap-3">
              {problem && (
                <SettingAction label={t["root.retry"]} busy={sync.refreshing}
                  onClick={() => sync.failed ? sync.refresh() : set("mobile_sync_enabled", true)} />
              )}
              <Toggle checked={enabled} ariaLabel={t["settings.mobileSyncEnable"]}
                onChange={checked => set("mobile_sync_enabled", checked)} />
            </div>
          </SettingRow>
          {!status && !sync.failed && <SkeletonRows count={2} />}
          {status && <>
            <SettingRow anchor="mobile_sync_address" label={t["settings.mobileSyncAddress"]}
              description={missing || !automatic ? <span className="text-warning">{addressHint}</span> : addressHint}>
              <div className="flex w-72 items-center gap-1">
                <SelectButton keyboard className="min-w-0 flex-1" value={preferred}
                  ariaLabel={t["settings.mobileSyncAddress"]} disabled={!automatic || sync.failed}
                  emptyLabel={automatic ? t["settings.mobileSyncAuto"].replace("{ip}", automatic) : t["settings.mobileSyncOffline"]}
                  options={addresses.map(({ address, name }) => ({ value: address, label: address + " · " + name }))}
                  onChange={value => set("mobile_sync_address", value)} />
                <Button variant="ghost" size="icon-sm" title={t["settings.mobileSyncCopyAddress"]}
                  disabled={!address || sync.failed} onClick={() => void copy(address, t["settings.mobileSyncAddressCopied"])}>
                  <Copy size={15} />
                </Button>
              </div>
            </SettingRow>
            <SettingRow anchor="mobile-pair" label={
              <span className="flex flex-wrap items-center gap-2">
                {t["settings.mobileSyncPhone"]}
                <Badge role="status" variant="outline">{t[status.paired ? "settings.mobileSyncPaired" : "settings.mobileSyncUnpaired"]}</Badge>
              </span>
            } description={<>
              <span className="tabular-nums">{pairHint}</span>
              {running && status.lastContact?.issues.map(issue => (
                <span key={issue} className="mt-1 block text-warning">{t[`settings.mobileSyncIssue.${issue}`]}</span>
              ))}
            </>}>
              <div className="flex flex-wrap items-center gap-2">
                <SettingAction label={t[status.paired ? "settings.mobileSyncReplace" : "settings.mobileSyncPair"]}
                  disabled={!running || sync.failed || !address} onClick={() => setTarget({ address, replacing: status.paired })} />
                {status.paired && (
                  <Button size="icon-sm" variant="ghost-danger" title={t["settings.mobileSyncRevoke"]} onClick={() => setConfirmRevoke(true)}>
                    <Unlink size={15} />
                  </Button>
                )}
              </div>
            </SettingRow>
          </>}
          <SettingRow anchor="mobile_sync_same_subnet" label={t["settings.mobileSyncSubnet"]}
            description={t["settings.mobileSyncSubnetDesc"]}>
            <Toggle checked={values.mobile_sync_same_subnet} ariaLabel={t["settings.mobileSyncSubnet"]}
              onChange={value => set("mobile_sync_same_subnet", value)} />
          </SettingRow>
        </div>
      </section>

      <SyncContent onDiarySettings={onDiarySettings} />

      <MobilePairingDialog address={target?.address ?? ""} replacing={!!target?.replacing}
        acceptedInvitation={status?.acceptedInvitation ?? null} onClose={closeInvitation}
        onCopy={payload => void copy(payload, t["settings.mobileSyncCopied"])} />
      <ConfirmDialog open={confirmRevoke} title={t["settings.mobileSyncRevoke"]}
        message={t["settings.mobileSyncRevokeConfirm"]} confirmLabel={t["settings.mobileSyncRevoke"]}
        onClose={() => setConfirmRevoke(false)}
        onConfirm={async () => {
          try {
            await sync.revoke();
            toast(t["settings.mobileSyncRevoked"], "success");
          } catch (error) {
            toast(t["settings.mobileSyncRevokeFailed"], "error");
            throw error;
          }
        }} />
      <Modal open={help} onClose={() => setHelp(false)} size="md" icon={CircleHelp}
        title={t["settings.mobileSyncHelp"]}>
        <div className="space-y-4 text-body leading-relaxed text-secondary">
          <p>{t["settings.mobileSyncNetworkHelp"]}</p>
          {status && <p>{t["settings.mobileSyncFirewall"].replace("{port}", String(status.port))}</p>}
          <p>{t["settings.mobileSyncPhoneHelp"]}</p>
        </div>
      </Modal>
    </>
  );
}
