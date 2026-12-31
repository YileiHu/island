import { useEffect, useRef, useState } from "react";
import Modal from "../Modal";
import Button from "../Button";
import Input from "../Input";
import Collapse from "../Collapse";
import { tagColor, type TagColorKey } from "../../lib/colors";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import type { GrowthDomain, GrowthDomainPatch } from "../../shared/models";
import GrowthThemeSwatches from "./GrowthThemeSwatches";

interface Props {
  open: boolean;
  domains: GrowthDomain[];
  onClose: () => void;
  onSaved: () => void;
}

export default function GrowthDomainModal({ open, domains, onClose, onSaved }: Props) {
  const { t } = useT();
  const showToast = useToast();
  const [drafts, setDrafts] = useState<Record<number, GrowthDomainPatch>>({});
  const [busy, setBusy] = useState(false);
  const [paletteFor, setPaletteFor] = useState<number | null>(null);
  const triggerRefs = useRef<Record<number, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (!open) return;
    setDrafts({});
    setPaletteFor(null);
  }, [open]);

  const edit = (id: number, patch: GrowthDomainPatch) => {
    setDrafts(prev => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  };
  const hasBlankName = domains.some(domain => drafts[domain.id]?.name?.trim() === "");

  const save = async () => {
    if (busy || hasBlankName) return;
    setBusy(true);
    try {
      for (const domain of domains) {
        const draft = drafts[domain.id];
        if (!draft) continue;
        const name = draft.name?.trim();
        const patch: GrowthDomainPatch = {};
        if (name && name !== domain.name) patch.name = name;
        if (draft.theme && draft.theme !== domain.theme) patch.theme = draft.theme;
        if (patch.name || patch.theme) await window.desktop.updateGrowthDomain(domain.id, patch);
      }
      onSaved();
      onClose();
    } catch {
      showToast(t["common.actionFailed"], "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t["growth.editDomains"]}
      position="center"
      size="md"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            {t["growth.cancel"]}
          </Button>
          <Button variant="primary" size="sm" disabled={busy || hasBlankName} onClick={() => void save()}>
            {t["growth.save"]}
          </Button>
        </>
      }
    >
      <div className="space-y-2">
        {domains.map(domain => {
          const draft = drafts[domain.id];
          const name = draft?.name ?? domain.name;
          const theme = tagColor((draft?.theme ?? domain.theme) as TagColorKey);
          const paletteOpen = paletteFor === domain.id;
          const paletteId = `growth-domain-palette-${domain.id}`;
          return (
            <div key={domain.id}>
              <div className="relative flex items-center">
                <Input
                  className="w-full min-w-0 pr-11"
                  value={name}
                  aria-label={`${t["growth.domainName"]} · ${domain.name}`}
                  aria-invalid={!name.trim()}
                  placeholder={t["growth.domainName"]}
                  onChange={event => edit(domain.id, { name: event.target.value })}
                />
                <Button
                  ref={node => { triggerRefs.current[domain.id] = node; }}
                  variant="plain"
                  size="icon-sm"
                  className="group absolute right-1"
                  title={t["growth.domainTheme"]}
                  aria-label={`${domain.name} · ${t["growth.domainTheme"]} · ${t[`tagColor.${theme.key}`]}`}
                  aria-expanded={paletteOpen}
                  aria-controls={paletteOpen ? paletteId : undefined}
                  onClick={() => setPaletteFor(paletteOpen ? null : domain.id)}
                >
                  <span className={`size-4 rounded-full motion-safe:transition-transform motion-safe:group-hover:scale-110 ${
                    paletteOpen ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : "ring-1 ring-strong/40"
                  }`}
                    style={{ backgroundColor: theme.bar }} />
                </Button>
              </div>
              <Collapse open={paletteOpen} unmountOnExit>
                <div id={paletteId} role="group" aria-label={t["growth.domainTheme"]}
                  className="mt-1.5 rounded-control border border-line/60 bg-elevated/40 p-2">
                  <GrowthThemeSwatches
                    value={theme.key}
                    onChange={key => {
                      edit(domain.id, { theme: key });
                      setPaletteFor(null);
                      triggerRefs.current[domain.id]?.focus({ preventScroll: true });
                    }}
                  />
                </div>
              </Collapse>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
