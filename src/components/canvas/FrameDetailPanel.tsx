import { Frame } from "lucide-react";
import { useT } from "../../i18n";
import type { CanvasGroup } from "../../lib/canvas/model";
import CanvasDetailPanel, { CanvasColorField } from "./CanvasDetailPanel";

import { TextField, Toggle } from "../settings/controls";

interface Props {
  frame: CanvasGroup;
  onChangeName: (name: string) => void;
  onChangeColor: (color: string) => void;
  onChangeMoveContents: (value: boolean) => void;
  onChangeLocked: (value: boolean) => void;
  onClose: () => void;
}

export default function FrameDetailPanel({
  frame,
  onChangeName,
  onChangeColor,
  onChangeMoveContents,
  onChangeLocked,
  onClose,
}: Props) {
  const { t } = useT();

  return (
    <CanvasDetailPanel icon={Frame} title={t["canvas.frameDetail"]} onClose={onClose}>
      <div>
        <label className="field-label">{t["canvas.frameName"]}</label>
        <TextField
          value={frame.name}
          onCommit={onChangeName}
          placeholder={t["canvas.groupNamePlaceholder"]}
        />
      </div>

      <CanvasColorField value={frame.color} onChange={onChangeColor} />

      <div>
        <div className="field-label">{t["canvas.frameBehavior"]}</div>
        <div className="space-y-3">
          {[
            { label: t["canvas.frameMoveContents"], hint: t["canvas.frameMoveContentsHint"], checked: frame.moveContents, change: onChangeMoveContents },
            { label: t["canvas.frameLocked"], hint: t["canvas.frameLockedHint"], checked: frame.locked, change: onChangeLocked },
          ].map(({ label, hint, checked, change }) => (
            <div key={label} className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1">
              <span className="text-control text-secondary">{label}</span>
              <Toggle ariaLabel={label} checked={checked} onChange={change} />
              <p className="col-span-2 text-caption leading-snug text-muted">{hint}</p>
            </div>
          ))}
        </div>
      </div>
    </CanvasDetailPanel>
  );
}
