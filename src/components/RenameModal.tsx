import type { ReactNode } from "react";
import { Pencil, type LucideIcon } from "lucide-react";
import { useT } from "../i18n";
import Button from "./Button";
import PromptModal from "./PromptModal";

interface Props {
  open: boolean;
  initialValue: string;
  onClose: () => void;
  onSubmit: (title: string) => void | boolean | Promise<void | boolean>;
  title?: string;
  icon?: LucideIcon;
  placeholder?: string;
  multiline?: boolean;
  description?: string;
  /** Optional extra footer action, e.g. clearing a diary display name. */
  secondaryAction?: { label: ReactNode; icon?: LucideIcon; onClick: () => void | Promise<void> };
}

export function RenameButton({ onClick }: { onClick: () => void }) {
  const { t } = useT();
  const label = t["menu.rename"];
  return (
    <Button variant="ghost" size="icon-sm" className="shrink-0" onClick={onClick} title={label} aria-label={label}>
      <Pencil size={14} />
    </Button>
  );
}

export default function RenameModal({ open, initialValue, onClose, onSubmit, title, icon, placeholder, multiline, description, secondaryAction }: Props) {
  const { t } = useT();

  return (
    <PromptModal
      open={open}
      title={title ?? t["menu.rename"]}
      icon={icon}
      initialValue={initialValue}
      placeholder={placeholder}
      multiline={multiline}
      selectOnFocus
      secondaryAction={secondaryAction}
      onSubmit={onSubmit}
      onClose={onClose}
    >
      {description && <p className="mt-3 text-control leading-relaxed text-secondary">{description}</p>}
    </PromptModal>
  );
}
