import { useT } from "../../i18n";
import { useSettings } from "../../lib/settings";
import ThemeOptions from "../ThemeOptions";
import { SectionHeader, Select, SettingBlock, SettingRow, Toggle } from "./controls";

export default function AppearanceSection() {
  const { t } = useT();
  const { values, set } = useSettings();

  return (
    <section>
      <SectionHeader title={t["settings.appearance"]} />
      <SettingBlock anchor="theme" label={t["settings.themeCase"]} description={t["settings.appearanceDesc"]}>
        <ThemeOptions />
      </SettingBlock>

      <div className="mt-10">
        <SectionHeader title={t["settings.visualEffects"]} />
      </div>
      <div className="space-y-3">
        <SettingRow anchor="background_decoration" label={t["settings.decoration"]} description={t["settings.decorationDesc"]}>
          <Select
            value={values.background_decoration}
            options={[
              { value: "off", label: t["settings.motionOff"] },
              { value: "soft", label: t["settings.decorationSoft"] },
              { value: "standard", label: t["settings.decorationStandard"] },
            ]}
            onChange={(v) => set("background_decoration", v as typeof values.background_decoration)}
          />
        </SettingRow>

        <SettingRow anchor="motion" label={t["settings.motion"]} description={t["settings.motionDesc"]}>
          <Select
            value={values.motion}
            options={[
              { value: "system", label: t["settings.modeSystem"] },
              { value: "on", label: t["settings.motionOn"] },
              { value: "off", label: t["settings.motionOff"] },
            ]}
            onChange={(v) => set("motion", v as typeof values.motion)}
          />
        </SettingRow>

        <SettingRow anchor="transparency_effects" label={t["settings.transparency"]} description={t["settings.transparencyDesc"]}>
          <Toggle ariaLabel={t["settings.transparency"]} checked={values.transparency_effects} onChange={(v) => set("transparency_effects", v)} />
        </SettingRow>
      </div>
    </section>
  );
}
