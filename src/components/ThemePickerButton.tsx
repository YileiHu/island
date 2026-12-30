import { useRef, useState } from "react";
import { Palette } from "lucide-react";
import { useT } from "../i18n";
import Button from "./Button";
import Modal from "./Modal";
import ThemeOptions from "./ThemeOptions";

export default function ThemePickerButton() {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const selected = useRef<HTMLButtonElement>(null);

  return (
    <>
      <Button variant="ghost" size="icon-sm" title={t["settings.appearance"]}
        active={open} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        <Palette size={16} strokeWidth={1.75} />
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} size="md" icon={Palette}
        title={t["settings.themeCase"]} initialFocusRef={selected}>
        <ThemeOptions selectedRef={selected} />
      </Modal>
    </>
  );
}
