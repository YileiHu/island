import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { useT } from "../../i18n";
import { useSettings } from "../../lib/settings";
import { useToast } from "../../lib/toast";
import Badge from "../Badge";
import Button from "../Button";
import MobileSyncSection from "./MobileSyncSection";
import { SectionHeader, SettingAction, SettingBlock, TextField } from "./controls";

export default function ExternalSection({ visible, onDiarySettings }: {
  visible: boolean;
  onDiarySettings: () => void;
}) {
  const { t } = useT();
  const toast = useToast();
  const { values, set } = useSettings();
  const [testing, setTesting] = useState(false);
  const save = (value: string) => set("browser_path", value.trim().replace(/^"(.*)"$/, "$1"));

  const chooseFile = async () => {
    try {
      const file = await window.desktop.selectFile();
      if (file) save(file);
    } catch {
      toast(t["common.actionFailed"], "error");
    }
  };

  const testBrowser = async () => {
    setTesting(true);
    try {
      const result = await window.desktop.openUrl("https://example.com");
      if (result === "failed") toast(t["settings.browserFailed"], "error");
      else if (result === "fallback") toast(t["settings.browserFallback"], "error");
      else toast(t[result === "custom" ? "settings.browserOpenedCustom" : "settings.browserOpenedSystem"], "success");
    } catch {
      toast(t["settings.browserFailed"], "error");
    } finally {
      setTesting(false);
    }
  };

  return (
    <>
      <MobileSyncSection visible={visible} onDiarySettings={onDiarySettings} />
      <section className="mt-10">
        <SectionHeader title={t["settings.browserTitle"]}
          count={<Badge variant="outline">{t[values.browser_path ? "settings.browserCustom" : "settings.browserDefault"]}</Badge>} />
        <SettingBlock anchor="browser_path" label={t["settings.browserPath"]} description={t["settings.browserDesc"]}>
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-[1_1_16rem]">
              <TextField value={values.browser_path} ariaLabel={t["settings.browserPath"]}
                placeholder={t["settings.browserPathPlaceholder"]} onCommit={save} mono />
            </div>
            <SettingAction label={t["settings.selectFile"]} onClick={chooseFile} />
            <SettingAction label={t["settings.browserTest"]} busy={testing} onClick={testBrowser} />
            <Button variant="ghost" size="icon-sm" disabled={!values.browser_path}
              onClick={() => save("")} title={t["settings.browserRestore"]}>
              <RotateCcw size={15} />
            </Button>
          </div>
        </SettingBlock>
      </section>
    </>
  );
}
