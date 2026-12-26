import { resolveTagColor } from "../lib/colors";
import CollectionMarker, { type CollectionChoice } from "./CollectionMarker";
import SelectButton from "./SelectButton";
import { SettingBlock } from "./settings/controls";

interface Props {
  label: string;
  emptyLabel: string;
  value: string;
  options: CollectionChoice[];
  onChange: (id: string) => void;
  /** Note groups without an explicit color follow their section card. */
  noteGroup?: boolean;
}

export default function CollectionField({ label, emptyLabel, value, options, onChange, noteGroup }: Props) {
  return (
    <SettingBlock label={label}>
      <SelectButton className="w-full" value={value} onChange={onChange} emptyLabel={emptyLabel}
        options={options.map(({ id, name, icon, color }) => ({
          value: id,
          label: name,
          icon: <CollectionMarker icon={icon} color={noteGroup ? resolveTagColor(name, color).bar : color} />,
        }))}
      />
    </SettingBlock>
  );
}
