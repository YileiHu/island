import { useState } from "react";
import { useT } from "../../i18n";
import Button from "../Button";
import Modal from "../Modal";
import EmbedSizeSlider from "./EmbedSizeSlider";
import { EMBED_SIZE_MAX, clampEmbedSize } from "./model";

interface Props {
  prompt: { title: string; value: string; write: (value: string) => void };
  onClose: () => void;
}

export default function CanvasSizePrompt({ prompt, onClose }: Props) {
  const { t } = useT();
  const [width, setWidth] = useState(() =>
    clampEmbedSize({ width: Number(prompt.value) || EMBED_SIZE_MAX })?.width ?? EMBED_SIZE_MAX,
  );
  return (
    <Modal open size="sm" title={prompt.title} onClose={onClose} footer={<>
      <Button variant="secondary" size="sm" onClick={onClose}>{t["common.cancel"]}</Button>
      <Button variant="primary" size="sm" onClick={() => { prompt.write(String(width)); onClose(); }}>
        {t["common.save"]}
      </Button>
    </>}>
      <EmbedSizeSlider width={width} label={prompt.title} onChange={setWidth} />
    </Modal>
  );
}
