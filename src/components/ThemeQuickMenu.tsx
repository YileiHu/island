import { useRef, useState } from "react";
import { Lock, Monitor, Moon, Palette, Sun } from "lucide-react";
import Badge from "./Badge";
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
        aria-label={t["settings.appearance"]}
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
        <div className="w-80 p-1.5">
          <div className="mb-2 flex min-h-5 items-center justify-between gap-2 px-1 text-caption font-medium text-secondary">
            {t["settings.colorMode"]}
            {pinned && (
              <Badge variant="outline" title={lockedHint} className="gap-1">
                <Lock size={10} aria-hidden />
                {t[resolvedMode === "dark" ? "settings.themeDarkOnly" : "settings.themeLightOnly"]}
              </Badge>
            )}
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

          <div className="my-3 border-t border-[color:var(--stroke-default)]" />

          <div className="px-1 pb-2 text-caption font-medium text-secondary">
            {t["settings.themeGrid"]}
          </div>
          <ThemeOptions
            activeId={themeId}
            onSelect={setTheme}
            labelFor={(th) => (lang === "en" ? th.nameEn : th.name)}
            titleFor={(th, hint) => `${lang === "en" ? th.nameEn : th.name}${hint}`}
            className="grid grid-cols-2 gap-1"
            ariaLabel={t["settings.themeGrid"]}
          />
        </div>
      </DropdownMenu>
    </>
  );
}
