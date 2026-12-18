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

interface SettingsContextValue {
  values: AppSettings;
  ready: boolean;
  get: <K extends SettingKey>(key: K) => AppSettings[K];
  set: <K extends SettingKey>(key: K, value: AppSettings[K]) => void;
  /** Re-read every setting after an out-of-band main-process write. */
  refresh: () => Promise<void>;
  reset: () => Promise<void>;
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
  const [values, setValues] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  // Stable accessor for callbacks that must not be re-created when any
  // setting changes (editor lifecycle, autosave scheduling, …)
  const valuesRef = useRef(values);
  valuesRef.current = values;

  const applyRawSettings = useCallback((raw: Record<string, string>) => {
    setValues((prev) => {
      const next = { ...prev };
      for (const key of SETTING_KEYS) {
        next[key] = decodeSetting(key, raw[key] ?? null) as never;
      }
      return next;
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    window.desktop
      .getAllSettings()
      .then((raw) => {
        if (!cancelled) applyRawSettings(raw);
      })
      .catch(() => { /* fall back to defaults */ })
      .finally(() => { if (!cancelled) setReady(true); });
    return () => { cancelled = true; };
  }, [applyRawSettings]);

  useLayoutEffect(() => {
    if (ready) window.dispatchEvent(new CustomEvent("island-motion-setting", { detail: values.motion }));
  }, [ready, values.motion]);

  useLayoutEffect(() => {
    document.documentElement.toggleAttribute("data-opaque-overlays", !values.transparency_effects);
  }, [values.transparency_effects]);

  const refresh = useCallback(async () => {
    try {
      applyRawSettings(await window.desktop.getAllSettings());
    } catch {
      // Keep the current values; the caller can retry on the next event.
    }
  }, [applyRawSettings]);

  const set = useCallback(<K extends SettingKey>(key: K, value: AppSettings[K]) => {
    const next = normalizeSetting(key, value);
    setValues((prev) => (prev[key] === next ? prev : { ...prev, [key]: next }));
    void window.desktop
      .setSetting(key, serializeSetting(key, next))
      .then(() => window.dispatchEvent(new Event("settings-saved")))
      .catch(() => { /* keep the in-memory value; it retries on the next edit */ });
  }, []);

  const reset = useCallback(async () => {
    setValues(DEFAULT_SETTINGS);
    await Promise.all(SETTING_KEYS.map((key) => window.desktop.setSetting(key, serializeSetting(key, DEFAULT_SETTINGS[key]))));
    // An out-of-band refresh (e.g. the diary-vault coordinator reacting to the
    // reset's own growth_diary_vault write) may have landed mid-reset; reassert
    // the defaults after every write completed.
    setValues(DEFAULT_SETTINGS);
  }, []);

  const get = useCallback(<K extends SettingKey>(key: K) => valuesRef.current[key], []);

  // Typography lives in CSS variables so every mounted editor/preview pane —
  // including hidden vault tabs — updates without rebuilding CodeMirror.
  useEffect(() => {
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
