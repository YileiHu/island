import { Pencil, PencilOff } from "lucide-react";
import { useT } from "../i18n";
import RenameModal from "./RenameModal";

interface Props {
  open: boolean;
  name: string;
  onSave: (name: string) => Promise<boolean>;
  onClose: () => void;
}

export default function DiaryRenameModal({ open, name, onSave, onClose }: Props) {
  const { t } = useT();
  return (
    <RenameModal
      open={open}
      initialValue={name}
      title={t["growth.diary.renameTitle"]}
      icon={Pencil}
      placeholder={t["growth.diary.renamePlaceholder"]}
      onClose={onClose}
      onSubmit={onSave}
      secondaryAction={name ? {
        label: t["growth.diary.nameClear"],
        icon: PencilOff,
        onClick: async () => { if (await onSave("")) onClose(); },
      } : undefined}
    />
  );
}
