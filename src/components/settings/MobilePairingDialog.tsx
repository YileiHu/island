import { useEffect, useEffectEvent, useState } from "react";
import { Clock3, Copy, QrCode, RefreshCw } from "lucide-react";
import { useT } from "../../i18n";
import { formatMediaTime } from "../../lib/mediaAccess";
import { useToast } from "../../lib/toast";
import type { MobileSyncPairing } from "../../shared/models";
import Button from "../Button";
import Modal from "../Modal";
import Spinner from "../Spinner";

interface Props {
  address: string;
  replacing: boolean;
  acceptedInvitation: number | null;
  onClose: () => void;
  onCopy: (payload: string) => void;
}

export default function MobilePairingDialog({ address, replacing, acceptedInvitation, onClose, onCopy }: Props) {
  const { t } = useT();
  const toast = useToast();
  const [invitation, setInvitation] = useState<MobileSyncPairing | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(Date.now);
  const cancelFailed = useEffectEvent(() => toast(t["settings.mobileSyncCancelFailed"], "error"));

  useEffect(() => {
    setInvitation(null);
    setFailed(false);
    if (!address) return;
    let closed = false;
    let id: number | undefined;
    const cancel = (key: number) => {
      void window.desktop.cancelMobilePairing(key).catch(cancelFailed);
    };
    void window.desktop.createMobilePairing(address).then(next => {
      if (closed) return cancel(next.id);
      id = next.id;
      setNow(Date.now());
      setInvitation(next);
    }).catch(() => {
      if (!closed) setFailed(true);
    });
    return () => {
      closed = true;
      if (id !== undefined) cancel(id);
    };
  }, [address, attempt]);

  const accepted = !!invitation && invitation.id === acceptedInvitation;
  useEffect(() => {
    if (!address || !accepted) return;
    onClose();
    toast(t["settings.mobileSyncPairDone"], "success");
  }, [address, accepted, onClose, toast, t]);

  const remaining = invitation ? Math.max(0, Math.ceil((invitation.expiresAt - now) / 1000)) : 0;
  const valid = !!invitation && !accepted && remaining > 0;
  useEffect(() => {
    if (!valid) return;
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 1000);
    window.addEventListener("focus", tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, [valid]);

  const preparing = !!address && !failed && !invitation;
  return (
    <Modal open={!!address} icon={QrCode} size="md" onClose={onClose}
      title={t[replacing ? "settings.mobileSyncReplace" : "settings.mobileSyncPair"]}
      footer={<>
        <Button size="sm" variant={valid ? "secondary" : "primary"} disabled={preparing || accepted}
          onClick={() => setAttempt(value => value + 1)}>
          <RefreshCw size={14} />{t["settings.mobileSyncRenew"]}
        </Button>
        {valid && (
          <Button size="sm" onClick={() => {
            if (invitation.expiresAt > Date.now()) onCopy(invitation.payload);
            else setNow(Date.now());
          }}>
            <Copy size={14} />{t["settings.mobileSyncCopy"]}
          </Button>
        )}
      </>}>
      <div className="space-y-3 text-control leading-relaxed text-secondary">
        <p className="text-body text-primary">{t["settings.mobileSyncScan"]}</p>
        {replacing && <p className="text-warning">{t["settings.mobileSyncReplaceHint"]}</p>}
        <div className="mx-auto grid aspect-square w-72 max-w-full place-items-center">
          {valid ? (
            <img className="h-auto max-w-full rounded-control" width={288} height={288}
              src={invitation.qr} alt={t["settings.mobileSyncQr"]} />
          ) : address && (
            <div role="status" className="flex items-center gap-2 text-center">
              {preparing && <Spinner size={18} />}
              {t[failed ? "settings.mobileSyncCreateFailed" : preparing ? "settings.mobileSyncPreparing"
                : accepted ? "settings.mobileSyncPairDone" : "settings.mobileSyncExpired"]}
            </div>
          )}
        </div>
        <div className="flex min-h-5 flex-wrap items-center justify-center gap-x-4 gap-y-1 tabular-nums">
          <span className="font-mono">{address}</span>
          {valid && <span role="timer" className="inline-flex items-center gap-1">
            <Clock3 size={14} />{t["settings.mobileSyncCountdown"].replace("{time}", formatMediaTime(remaining))}
          </span>}
        </div>
        <p className="text-center text-caption text-tertiary">{t["settings.mobileSyncLifetime"]}</p>
      </div>
    </Modal>
  );
}
