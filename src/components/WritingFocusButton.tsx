import { Maximize2, Minimize2 } from "lucide-react";
import { useT } from "../i18n";
import { shortcutTitle } from "../lib/useShortcuts";
import { useSettings } from "../lib/settings";
import Button from "./Button";

export default function WritingFocusButton({ active, onToggle }: { active: boolean; onToggle: () => void }) {
  const { t } = useT();
  const { values } = useSettings();
  const label = active ? t["growth.diary.exitFocus"] : t["growth.diary.focus"];
  return (
    <Button
      variant="ghost"
      size="xs"
      active={active}
      title={shortcutTitle(label, values.shortcuts.writingFocus)}
      onClick={onToggle}
    >
      {active ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
      {label}
    </Button>
  );
}
