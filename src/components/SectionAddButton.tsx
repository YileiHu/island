import { Plus } from "lucide-react";
import Button from "./Button";

export interface SectionAddAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}

export default function SectionAddButton({ label, onClick, disabled }: SectionAddAction) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      title={label}
      disabled={disabled}
      onClick={event => {
        event.stopPropagation();
        onClick();
      }}
    >
      <Plus size={14} />
    </Button>
  );
}
