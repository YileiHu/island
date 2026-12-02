import { useRef, useState } from "react";
import { Monitor, Moon, Palette, Sun } from "lucide-react";
import Button from "./Button";
import { DropdownMenu } from "./DropdownMenu";
import SegmentedToggle from "./SegmentedToggle";
import ThemeOptions from "./ThemeOptions";
import { useT } from "../i18n";
import { useTheme } from "../theme/ThemeProvider";
import type { ColorMode } from "../shared/settings";

export default function ThemeQuickMenu() {
  const { t, lang } = useT();
  const { themeId, setTheme, mode, setMode, resolvedMode, pinned } = useTheme();
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  const lockedHint = t[resolvedMode === "dark" ? "settings.themeLockedDark" : "settings.themeLockedLight"];

  return (
    <>
      <Button
        ref={anchorRef}
        variant="ghost"
        size="icon-sm"
        onClick={() => setOpen((v) => !v)}
        title={t["settings.appearance"]}
        aria-haspopup="menu"
        aria-expanded={open}
        active={open}
      >
        <Palette size={16} strokeWidth={1.5} />
      </Button>

      <DropdownMenu
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={anchorRef}
        align="right"
      >
        <div className="w-72 p-1.5">
          <div className="px-1 pb-2 text-caption font-medium text-secondary">
            {t["settings.colorMode"]}
          </div>
          <SegmentedToggle<ColorMode>
            value={pinned ? resolvedMode : mode}
            onChange={setMode}
            className="w-full"
            stretch
            options={[
              { value: "dark", label: t["settings.modeDark"], icon: Moon, disabled: pinned },
              { value: "light", label: t["settings.modeLight"], icon: Sun, disabled: pinned },
              { value: "system", label: t["settings.modeSystem"], icon: Monitor, disabled: pinned },
            ]}
          />
          {pinned && (
            <p className="px-1 pt-2 text-meta leading-relaxed text-muted">{lockedHint}</p>
          )}

          <div className="border-t border-strong/50 my-3" />

          <div className="px-1 pb-2 text-caption font-medium text-secondary">
            {t["settings.themeGrid"]}
          </div>
          <ThemeOptions
            activeId={themeId}
            onSelect={setTheme}
            labelFor={(th) => (lang === "en" ? th.nameEn : th.name)}
            titleFor={(th, hint) => `${lang === "en" ? th.nameEn : th.name}${hint}`}
            className="grid grid-cols-2 gap-1"
            separatorSpan="col-span-2"
            ariaLabel={t["settings.themeGrid"]}
          />
        </div>
      </DropdownMenu>
    </>
  );
}
