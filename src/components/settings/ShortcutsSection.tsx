import { useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { useT } from "../../i18n";
import { useSettings } from "../../lib/settings";
import {
  DEFAULT_SHORTCUTS,
  GLOBAL_SHORTCUT_ACTIONS,
  SHORTCUT_ACTIONS,
  formatShortcut,
  isReservedShortcut,
  isValidShortcut,
  shortcutFromEvent,
  type ShortcutAction,
} from "../../shared/shortcuts";
import Button from "../Button";
import { CONTROL_CLASSES } from "../Input";
import { SectionHeader, SettingRow, Toggle } from "./controls";
import type { GlobalShortcutStatus } from "../../shared/models";

type RecorderError = "conflict" | "reserved";

function ShortcutRecorder({
  value,
  conflictFor,
  onChange,
}: {
  value: string;
  conflictFor: (combo: string) => string | undefined;
  onChange: (combo: string) => void;
}) {
  const { t } = useT();
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<RecorderError | null>(null);
  const [otherLabel, setOtherLabel] = useState("");
  const buttonRef = useRef<HTMLButtonElement>(null);

  const stopRecording = () => {
    setRecording(false);
    setError(null);
    buttonRef.current?.blur();
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          setError(null);
          setRecording(true);
        }}
        onBlur={() => {
          if (!recording) return;
          setRecording(false);
          setError(null);
        }}
        onKeyDown={(e) => {
          if (!recording) return;
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            stopRecording();
            return;
          }
          const combo = shortcutFromEvent(e.nativeEvent);
          if (!combo) return;
          e.preventDefault();
          e.stopPropagation();
          setError(null);
          if (isReservedShortcut(combo) || !isValidShortcut(combo)) {
            setError("reserved");
            return;
          }
          const conflict = conflictFor(combo);
          if (conflict) {
            setOtherLabel(conflict);
            setError("conflict");
            return;
          }
          onChange(combo);
          stopRecording();
        }}
        title={t["settings.shortcutRecording"]}
        data-shortcut-recorder=""
        className={`${CONTROL_CLASSES} min-w-[150px] flex items-center justify-center gap-1 ${
          recording ? "accent-ring border-[var(--accent)]" : ""
        }`}
      >
        {recording ? (
          <span className="text-caption text-muted">{t["settings.shortcutRecording"]}</span>
        ) : (
          formatShortcut(value).map((part, index) => (
            <span key={`${part}-${index}`} className="flex items-center gap-1">
              {index > 0 && <span className="text-caption text-muted">+</span>}
              <kbd className="px-1.5 py-0.5 rounded-chip border border-[var(--inset-border)] surface-raised text-caption text-secondary font-medium">
                {part}
              </kbd>
            </span>
          ))
        )}
      </button>
      {error && (
        <span className="text-caption text-danger max-w-[220px] text-right leading-snug">
          {error === "conflict"
            ? t["settings.shortcutConflict"].replace("{name}", otherLabel)
            : t["settings.shortcutReserved"]}
        </span>
      )}
    </div>
  );
}

export default function ShortcutsSection() {
  const { t } = useT();
  const { values, set } = useSettings();
  const shortcuts = values.shortcuts;
  const [globalStatus, setGlobalStatus] = useState<GlobalShortcutStatus | null>(null);

  useEffect(() => {
    let cancelled = false;
    window.desktop
      .getGlobalShortcutStatus()
      .then((status) => { if (!cancelled) setGlobalStatus(status); })
      .catch(() => { /* the warning is optional */ });
    return () => { cancelled = true; };
  }, [shortcuts.quickCapture, shortcuts.showMain]);

  const update = (action: ShortcutAction, combo: string) => {
    set("shortcuts", { ...shortcuts, [action]: combo });
  };

  const rows = [
    { action: "globalSearch" as const, label: t["global.title"], description: t["global.hint"] },
    {
      action: "toggleReadEdit" as const,
      label: t["settings.shortcutToggleReadEdit"],
      description: t["settings.shortcutToggleReadEditDesc"],
    },
    {
      action: "writingFocus" as const,
      label: t["growth.diary.focus"],
      description: t["settings.shortcutWritingFocusDesc"],
    },
    {
      action: "recentTab" as const,
      label: t["workspace.recentTab"],
      description: t["workspace.recentTabDesc"],
    },
    {
      action: "reverseTab" as const,
      label: t["workspace.reverseTab"],
      description: t["workspace.reverseTabDesc"],
    },
    {
      action: "historyBack" as const,
      label: t["workspace.historyBack"],
      description: t["workspace.historyBackDesc"],
    },
    {
      action: "historyForward" as const,
      label: t["workspace.historyForward"],
      description: t["workspace.historyForwardDesc"],
    },
    {
      action: "reopenClosed" as const,
      label: t["workspace.reopenClosed"],
      description: t["workspace.reopenClosedDesc"],
    },
    {
      action: "quickCapture" as const,
      label: t["settings.shortcutQuickCapture"],
      description: t["settings.shortcutQuickCaptureDesc"],
    },
    {
      action: "showMain" as const,
      label: t["settings.shortcutShowMain"],
      description: t["settings.shortcutShowMainDesc"],
    },
  ];

  const labelFor = (action: ShortcutAction) => rows.find(row => row.action === action)!.label;
  const conflictFor = (action: ShortcutAction, combo: string) => {
    const other = SHORTCUT_ACTIONS.find(candidate => candidate !== action &&
      (shortcuts[candidate] === combo || DEFAULT_SHORTCUTS[candidate] === combo));
    return other && labelFor(other);
  };

  const allDefault = values.double_shift_search && SHORTCUT_ACTIONS.every((action) => shortcuts[action] === DEFAULT_SHORTCUTS[action]);
  // Only warn about an OS registration that failed for the combo currently
  // stored (a stale status after editing would be misleading).
  const failedGlobalActions = GLOBAL_SHORTCUT_ACTIONS.filter((action) => {
    const state = globalStatus?.[action];
    return state !== undefined && !state.registered && state.shortcut === shortcuts[action];
  });

  return (
    <section>
      <SectionHeader title={t["settings.shortcuts"]} description={t["settings.shortcutsDesc"]} />

      <div className="space-y-3">
        <SettingRow label={t["global.shift"]} description={t["global.shiftHint"]}>
          <Toggle checked={values.double_shift_search} onChange={value => set("double_shift_search", value)} />
        </SettingRow>
        {rows.map(({ action, label, description }) => {
          return (
            <SettingRow key={action} label={label} description={description}>
              <div className="flex items-center gap-1">
                <ShortcutRecorder
                  value={shortcuts[action]}
                  conflictFor={combo => conflictFor(action, combo)}
                  onChange={(combo) => update(action, combo)}
                />
                <Button
                  variant="ghost"
                  size="icon-sm"
                  title={t["settings.shortcutReset"]}
                  disabled={shortcuts[action] === DEFAULT_SHORTCUTS[action]}
                  onClick={() => update(action, DEFAULT_SHORTCUTS[action])}
                >
                  <RotateCcw size={12} />
                </Button>
              </div>
            </SettingRow>
          );
        })}

        {failedGlobalActions.map((action) => (
          <p key={action} className="px-1 text-caption leading-snug text-danger">
            {t["settings.shortcutGlobalFailed"]
              .replace("{name}", labelFor(action))
              .replace("{shortcut}", formatShortcut(shortcuts[action]).join("+"))}
          </p>
        ))}

        <div className="flex justify-end">
          <Button
            variant="secondary"
            size="sm"
            disabled={allDefault}
            onClick={() => { set("shortcuts", { ...DEFAULT_SHORTCUTS }); set("double_shift_search", true); }}
          >
            <RotateCcw size={14} />
            {t["settings.shortcutResetAll"]}
          </Button>
        </div>
      </div>
    </section>
  );
}
