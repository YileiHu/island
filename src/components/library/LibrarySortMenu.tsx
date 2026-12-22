import { useCallback, useRef, useState } from "react";
import { ArrowDownWideNarrow, ArrowUpNarrowWide } from "lucide-react";
import { useT } from "../../i18n";
import { menuGroups } from "../../lib/menuGroups";
import Button from "../Button";
import { DropdownMenu } from "../DropdownMenu";
import { MenuRows } from "../MenuRows";

interface Props<T extends string> {
  title: string;
  value: T;
  options: { value: T; label: string }[];
  ascending: boolean;
  onSort: (value: T) => void;
  onDirection: (ascending: boolean) => void;
}

export default function LibrarySortMenu<T extends string>({ title, value, options, ascending, onSort, onDirection }: Props<T>) {
  const { t } = useT();
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const Icon = ascending ? ArrowUpNarrowWide : ArrowDownWideNarrow;
  const direction = (asc: boolean) => t[asc ? "pdf.sortAsc" : "pdf.sortDesc"];
  const tooltip = [title, options.find(option => option.value === value)?.label, direction(ascending)].join(" · ");
  const items = menuGroups(
    options.map(option => ({
      label: option.label,
      checked: option.value === value,
      onClick: () => { if (option.value !== value) onSort(option.value); },
    })),
    [true, false].map(asc => ({
      label: direction(asc),
      checked: asc === ascending,
      onClick: () => { if (asc !== ascending) onDirection(asc); },
    })),
  );
  return <>
    <Button ref={anchor} variant="ghost" size="icon-sm" title={tooltip} aria-expanded={open} aria-haspopup="menu"
      onClick={() => setOpen(current => !current)}><Icon size={16} /></Button>
    <DropdownMenu open={open} onClose={close} anchorRef={anchor} align="right" keyboard className="min-w-[180px]">
      <MenuRows items={items} onClose={close} />
    </DropdownMenu>
  </>;
}
