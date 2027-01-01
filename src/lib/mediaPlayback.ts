import type { Translation } from "../i18n/zh";
import { MEDIA_RATES } from "../shared/settings";

export const mediaRates = MEDIA_RATES.map(value => ({ value, label: value + "×" }));

export function playbackOptions(t: Translation) {
  return (["stop", "sequence", "repeatOne"] as const).map(value => ({
    value, label: t[`media.${value}`],
  }));
}
