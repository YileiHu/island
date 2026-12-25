import { ChevronLeft, ChevronRight } from "lucide-react";
import { useT } from "../i18n";
import Button from "./Button";

interface Props {
  page: number;
  pages: number;
  disabled?: boolean;
  onChange: (page: number) => void;
}

export default function PageControls({ page, pages, disabled, onChange }: Props) {
  const { t } = useT();
  if (pages <= 1) return null;
  return <>
    <Button variant="ghost" size="icon-sm" aria-label={t["pdf.reader.previous"]}
      disabled={disabled || page <= 1} onClick={() => onChange(page - 1)}><ChevronLeft size={16} /></Button>
    <span aria-live="polite" className="min-w-12 px-1 text-center tabular-nums">{page} / {pages}</span>
    <Button variant="ghost" size="icon-sm" aria-label={t["pdf.reader.next"]}
      disabled={disabled || page >= pages} onClick={() => onChange(page + 1)}><ChevronRight size={16} /></Button>
  </>;
}
