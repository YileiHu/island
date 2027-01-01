import { useT } from "../../i18n";
import { mediaRates, playbackOptions } from "../../lib/mediaPlayback";
import { useSettings } from "../../lib/settings";
import { SectionHeader, Select, SettingRow, Slider } from "./controls";

export default function ReadingSection() {
  const { t } = useT();
  const { values, set } = useSettings();

  return (
    <section>
      <SectionHeader title={t["settings.reader"]} />
      <div className="space-y-3">
        <SettingRow anchor="pdf_default_zoom" label={t["settings.pdfDefaultZoom"]} description={t["settings.pdfDefaultZoomDesc"]}>
          <Slider
            ariaLabel={t["settings.pdfDefaultZoom"]}
            value={values.pdf_default_zoom}
            min={10}
            max={200}
            step={10}
            format={(v) => `${v}%`}
            onChange={(v) => set("pdf_default_zoom", v)}
          />
        </SettingRow>
        <SettingRow anchor="pdf_default_spread" label={t["settings.pdfLayout"]} description={t["settings.pdfLayoutDesc"]}>
          <Select value={values.pdf_default_spread ? "spread" : "single"} options={[
            { value: "single", label: t["pdf.reader.single"] },
            { value: "spread", label: t["pdf.reader.spread"] },
          ]} onChange={v => set("pdf_default_spread", v === "spread")} />
        </SettingRow>
      </div>
      <div className="mt-10">
        <SectionHeader title={t["settings.player"]} description={t["settings.playerDesc"]} />
        <div className="space-y-3">
          <SettingRow anchor="media_default_rate" label={t["settings.mediaRate"]}>
            <Select value={values.media_default_rate} options={mediaRates}
              onChange={v => set("media_default_rate", v as typeof values.media_default_rate)} />
          </SettingRow>
          <SettingRow anchor="media_playback" label={t["settings.playback"]}>
            <Select value={values.media_playback} options={playbackOptions(t)}
              onChange={v => set("media_playback", v as typeof values.media_playback)} />
          </SettingRow>
        </div>
      </div>
    </section>
  );
}
