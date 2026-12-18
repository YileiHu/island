import { useT } from "../i18n";
import Button from "./Button";

/** A failed refresh keeps the current content and offers an inline retry. */
export default function RetryNotice({ message, onRetry }: {
  message: string;
  onRetry: () => void;
}) {
  const { t } = useT();
  return (
    <div role="alert" className="motion-fade flex shrink-0 items-center justify-center gap-3 px-3 py-2 text-control">
      <span className="min-w-0 break-words text-secondary">{message}</span>
      <Button variant="secondary" size="sm" onClick={onRetry}>{t["vault.retry"]}</Button>
    </div>
  );
}
