import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  DEFAULT_SETTINGS,
  SETTING_KEYS,
  decodeSetting,
  normalizeSetting,
  serializeSetting,
  type AppSettings,
  type SettingKey,
} from "../shared/settings";
import { useToast } from "./toast";
import { useT } from "../i18n";

export function startupPreferences() {
  const { theme, scheme, decoration } = document.documentElement.dataset;
  return {
    theme: decodeSetting("theme", theme ?? null),
    background_decoration: decodeSetting("background_decoration", decoration ?? null),
    color_mode: decodeSetting("color_mode", scheme ?? null),
  };
}

interface SettingsContextValue {
  values: AppSettings;
  ready: boolean;
  get: <K extends SettingKey>(key: K) => AppSettings[K];
  set: <K extends SettingKey>(key: K, value: AppSettings[K]) => void;
  /** Re-read every setting after an out-of-band main-process write. */
  refresh: () => Promise<void>;
  reset: (keys?: readonly SettingKey[]) => Promise<void>;
}

// Note body/heading/bold colors are exposed as --md-{body,hN,bold}-{dark,light};
// the stylesheet aliases the active one to --md-body / --md-hN / --md-bold by
// data-mode.
const MD_COLOR_KEYS = [
  "md_body_dark", "md_h1_dark", "md_h2_dark", "md_h3_dark", "md_h4_dark", "md_h5_dark", "md_h6_dark", "md_bold_dark",
  "md_body_light", "md_h1_light", "md_h2_light", "md_h3_light", "md_h4_light", "md_h5_light", "md_h6_light", "md_bold_light",
] as const;

const SettingsContext = createContext<SettingsContextValue>({
  values: DEFAULT_SETTINGS,
  ready: false,
  get: (key) => DEFAULT_SETTINGS[key],
  set: () => {},
  refresh: async () => {},
  reset: async () => {},
});

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [values, setValues] = useState<AppSettings>(() => ({ ...DEFAULT_SETTINGS, ...startupPreferences() }));
  const toast = useToast();
  const { t } = useT();
  // A late read or a failed write must never undo a newer edit of the same key.
  const revisions = useRef(new Map<SettingKey, number>());
  const pending = useRef(new Set<SettingKey>());
  const confirmed = useRef(new Map<SettingKey, number>());
  const saved = useRef<AppSettings>({ ...values });
  const [ready, setReady] = useState(false);
  // Stable accessor for callbacks that must not be re-created when any
  // setting changes (editor lifecycle, autosave scheduling, …)
  const valuesRef = useRef(values);
  valuesRef.current = values;

  const readSettings = useCallback(async (cancelled: () => boolean = () => false) => {
    const before = new Map(revisions.current);
    const raw = await window.desktop.getAllSettings();
    if (cancelled()) return;
    const patch: Partial<AppSettings> = {};
    for (const key of SETTING_KEYS) {
      if (pending.current.has(key) || before.get(key) !== revisions.current.get(key)) continue;
      const value = decodeSetting(key, raw[key] ?? null);
      saved.current[key] = value as never;
      patch[key] = value as never;
    }
    setValues((prev) => ({ ...prev, ...patch }));
  }, []);

  useEffect(() => {
    let cancelled = false;
    void readSettings(() => cancelled)
      .catch(() => { /* fall back to defaults */ })
      .finally(() => { if (!cancelled) setReady(true); });
    return () => { cancelled = true; };
  }, [readSettings]);

  useLayoutEffect(() => {
    if (ready) window.dispatchEvent(new CustomEvent("island-motion-setting", { detail: values.motion }));
  }, [ready, values.motion]);

  useLayoutEffect(() => {
    document.documentElement.toggleAttribute("data-opaque-overlays", !values.transparency_effects);
  }, [values.transparency_effects]);

  const refresh = useCallback(async () => {
    try {
      await readSettings();
    } catch {
      // Keep the current values; the caller can retry on the next event.
    }
  }, [readSettings]);

  const persist = useCallback(async <K extends SettingKey>(key: K, value: AppSettings[K]) => {
    const next = normalizeSetting(key, value);
    const revision = (revisions.current.get(key) ?? 0) + 1;
    revisions.current.set(key, revision);
    pending.current.add(key);
    setValues(prev => prev[key] === next ? prev : { ...prev, [key]: next });
    try {
      await window.desktop.setSetting(key, serializeSetting(key, next));
      if (revision > (confirmed.current.get(key) ?? 0)) {
        saved.current[key] = next;
        confirmed.current.set(key, revision);
      }
      return revisions.current.get(key) === revision;
    } catch (error) {
      if (revisions.current.get(key) !== revision) return false;
      const previous = saved.current[key];
      setValues(prev => ({ ...prev, [key]: previous }));
      throw error;
    } finally {
      if (revisions.current.get(key) === revision) pending.current.delete(key);
    }
  }, []);

  const set = useCallback(<K extends SettingKey>(key: K, value: AppSettings[K]) => {
    void persist(key, value).then(current => {
      if (current) window.dispatchEvent(new Event("settings-saved"));
    }).catch(() => toast(t["common.saveFailed"], "error"));
  }, [persist, toast, t]);

  const reset = useCallback(async (keys: readonly SettingKey[] = SETTING_KEYS) => {
    // Presets are authored content, even though their storage is a setting.
    const results = await Promise.allSettled(keys.filter(key => key !== "canvas_presets")
      .map(key => persist(key, DEFAULT_SETTINGS[key])));
    const failure = results.find(result => result.status === "rejected");
    if (failure) throw failure.reason;
  }, [persist]);

  const get = useCallback(<K extends SettingKey>(key: K) => valuesRef.current[key], []);

  // Typography lives in CSS variables so every mounted editor/preview pane —
  // including hidden vault tabs — updates without rebuilding CodeMirror.
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--content-font-size", `${values.content_font_size}px`);
    root.style.setProperty("--content-line-height", String(values.content_line_height));
    root.style.setProperty("--content-width", `${values.content_width}px`);
  }, [values.content_font_size, values.content_line_height, values.content_width]);

  useEffect(() => {
    const root = document.documentElement;
    for (const key of MD_COLOR_KEYS) {
      root.style.setProperty(`--${key.replace(/_/g, "-")}`, values[key]);
    }
  }, [
    values.md_body_dark, values.md_h1_dark, values.md_h2_dark, values.md_h3_dark, values.md_h4_dark,
    values.md_h5_dark, values.md_h6_dark, values.md_bold_dark,
    values.md_body_light, values.md_h1_light, values.md_h2_light, values.md_h3_light, values.md_h4_light,
    values.md_h5_light, values.md_h6_light, values.md_bold_light,
  ]);

  // The fixed colours above stay written either way; this attribute only
  // decides which set the stylesheet aliases --md-h* to. Off by default means
  // the theme's palette is what people see.
  useEffect(() => {
    const root = document.documentElement;
    if (values.md_colors_fixed) delete root.dataset.mdThemeColors;
    else root.dataset.mdThemeColors = "on";
  }, [values.md_colors_fixed]);

  const value = useMemo(
    () => ({ values, ready, get, set, refresh, reset }),
    [values, ready, get, set, refresh, reset],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  return useContext(SettingsContext);
}
