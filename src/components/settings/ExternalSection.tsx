import { useEffect, useState } from "react";
import { ExternalLink, FileSearch } from "lucide-react";
import { useT } from "../../i18n";
import Button from "../Button";
import MobileSyncSection from "./MobileSyncSection";
import { SectionHeader, SettingBlock, TextField } from "./controls";

interface Props {
  onSaved: () => void;
}

export default function ExternalSection({ onSaved }: Props) {
  const { t } = useT();
  const [browserPath, setBrowserPath] = useState("");

  useEffect(() => {
    void window.desktop.getSetting("browser_path").then((bp) => { if (bp) setBrowserPath(bp); });
  }, []);

  const save = async (value: string) => {
    setBrowserPath(value);
    await window.desktop.setSetting("browser_path", value);
    onSaved();
  };

  const chooseFile = async () => {
    const file = await window.desktop.selectFile();
    if (file) await save(file);
  };

  return (
    <section>
      <SectionHeader title={t["settings.external"]} description={t["settings.externalDesc"]} />

      <div className="space-y-3">
        <MobileSyncSection />
        <SettingBlock label={t["settings.browserPath"]} description={t["settings.browserPathPlaceholder"]}>
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <TextField value={browserPath} ariaLabel={t["settings.browserPath"]} onCommit={save} mono />
            </div>
            <div className="flex flex-shrink-0 items-center gap-0.5">
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={chooseFile}
                title={t["settings.selectFile"]}
                aria-label={t["settings.selectFile"]}
              >
                <FileSearch size={14} />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => window.desktop.openUrl("https://example.com")}
                title={t["settings.browserTest"]}
                aria-label={t["settings.browserTest"]}
              >
                <ExternalLink size={14} />
              </Button>
            </div>
          </div>
        </SettingBlock>
      </div>
    </section>
  );
}
