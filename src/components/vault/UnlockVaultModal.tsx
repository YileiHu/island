import VaultPrivacyModal from "./VaultPrivacyModal";

interface Props {
  open: boolean;
  onClose: () => void;
  onUnlock: (password: string) => Promise<void>;
}

export default function UnlockVaultModal(props: Props) {
  return <VaultPrivacyModal {...props} mode="unlock" />;
}
