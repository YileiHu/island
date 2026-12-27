import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { DropdownMenu, DropdownMenuDivider, DropdownMenuItem } from "./DropdownMenu";
import { MenuRows, type MenuItem } from "./MenuRows";
import { CONTROL_CLASSES } from "./Input";

export interface SelectOption {
  value: string;
  label: string;
  /** Extra context for names that can collide, such as vault paths. */
  title?: string;
  /** Leading menu icon, also used by icon-only triggers. */
  icon?: ReactNode;
  /** Start a new section without a heading in a flat list. */
  dividerBefore?: boolean;
}

export interface SelectGroup {
  color?: string;
  label: string;
  options: SelectOption[];
}

interface BaseProps {
  /** Flat list. Ignored when `groups` is provided. */
  options?: SelectOption[];
  /** Sectioned list: long capability/project lists are grouped by domain. */
  groups?: SelectGroup[];
  cascade?: boolean;
  /** Adds a first item that clears the value, e.g. "none". In multiple mode it clears every selection. */
  emptyLabel?: string;
  placeholder?: string;
  /** Replaces the trigger's accessible name, which is otherwise just the value. */
  ariaLabel?: string;
  /** Show the selected icon, falling back to the label when absent. */
  iconOnly?: boolean;
  className?: string;
  disabled?: boolean;
  align?: "left" | "right";
  side?: "bottom" | "top";
  keyboard?: boolean;
  /** `pill` is the compact toolbar capsule; `default` is the form field. */
  variant?: "default" | "pill";
}

interface SingleProps extends BaseProps {
  multiple?: false;
  value: string;
  onChange: (value: string) => void;
}

interface MultiProps extends BaseProps {
  /** Multi-select menu stays open while toggling and marks every chosen option. */
  multiple: true;
  values: string[];
  onChangeMany: (values: string[]) => void;
}

type Props = SingleProps | MultiProps;

// Keep a single glass surface. Clip only the rows covered by the sticky heading.
function trackGroupHeadings(list: HTMLDivElement | null) {
  const menu = list?.closest<HTMLElement>("[data-menu-root]");
  if (!list || !menu) return;
  const groups = Array.from(list.children, group => ({
    heading: group.firstElementChild as HTMLElement,
    rows: group.lastElementChild as HTMLElement,
  }));
  const update = () => {
    const offsets = groups.map(({ heading }) => heading.offsetTop);
    groups.forEach(({ rows }, i) => {
      rows.style.clipPath = offsets[i] ? `inset(${offsets[i]}px 0 0)` : "";
    });
  };
  const observer = new ResizeObserver(update);
  observer.observe(menu);
  observer.observe(list);
  menu.addEventListener("scroll", update);
  update();
  return () => {
    observer.disconnect();
    menu.removeEventListener("scroll", update);
  };
}

export default function SelectButton(props: Props) {
  const {
    options,
    groups,
    cascade = false,
    emptyLabel,
    placeholder,
    ariaLabel,
    iconOnly = false,
    className = "",
    disabled = false,
    align,
    side,
    keyboard,
    variant = "default",
  } = props;
  const multiple = props.multiple === true;
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);
  const allOptions = groups ? groups.flatMap((group) => group.options) : (options ?? []);
  const hasIcons = allOptions.some(option => option.icon);
  const value = props.multiple ? "" : props.value;
  const selectedValues = props.multiple ? props.values : [];
  const selected = allOptions.find((option) => option.value === value);
  const selectedOptions = multiple ? allOptions.filter(option => selectedValues.includes(option.value)) : [];
  const muted = multiple ? selectedOptions.length === 0 : value === "" || selected === undefined;
  const triggerLabel = multiple
    ? selectedOptions.length === 0
      ? emptyLabel ?? placeholder ?? ""
      : selectedOptions.length === 1
        ? selectedOptions[0].label
        : `${selectedOptions[0].label} +${selectedOptions.length - 1}`
    : selected?.label ?? (value === "" ? emptyLabel : undefined) ?? placeholder ?? value;
  const tooltip = multiple
    ? selectedOptions.length > 0
      ? selectedOptions.map(option => option.title ?? option.label).join(" · ")
      : triggerLabel
    : selected?.title ?? triggerLabel;
  // A menu with no actionable item (no options and no clear-current item) would
  // open as an empty box, so the trigger behaves as disabled instead.
  const hasMenuItems = allOptions.length > 0 || emptyLabel !== undefined;
  const interactive = !disabled && hasMenuItems;

  useEffect(() => {
    if (!hasMenuItems) setOpen(false);
  }, [hasMenuItems]);

  const refocus = () => {
    if (keyboard) anchorRef.current?.querySelector("button")?.focus();
  };
  const choose = (next: string) => {
    refocus();
    setOpen(false);
    if (!props.multiple) props.onChange(next);
  };
  const clearAll = () => {
    refocus();
    setOpen(false);
    if (props.multiple) props.onChangeMany([]);
  };
  const toggleValue = (next: string) => {
    if (!props.multiple) return;
    const values = props.values.includes(next)
      ? props.values.filter(item => item !== next)
      : [...props.values, next];
    props.onChangeMany(values);
  };
  const isSelected = (optionValue: string) =>
    props.multiple ? props.values.includes(optionValue) : value === optionValue;

  const renderOption = (option: SelectOption) => (
    <DropdownMenuItem
      key={option.value}
      onClick={() => props.multiple ? toggleValue(option.value) : choose(option.value)}
      icon={hasIcons ? option.icon ?? null : undefined}
      active={isSelected(option.value)}
    >
      <span className="min-w-0 flex-1 break-words text-left" data-tooltip={option.title}>{option.label}</span>
    </DropdownMenuItem>
  );

  const cascadeItems: MenuItem[] | undefined = cascade && !props.multiple && groups
    ? groups.filter(group => group.options.length).map(group => ({
        label: group.label,
        icon: group.color && <span className="size-2 rounded-full" style={{ backgroundColor: group.color }} />,
        checked: group.options.some(option => option.value === value),
        children: group.options.map(option => ({
          label: option.label,
          icon: option.icon,
          checked: option.value === value,
          onClick: () => choose(option.value),
        })),
      }))
    : undefined;
  if (cascadeItems && emptyLabel !== undefined) {
    cascadeItems.unshift({ label: emptyLabel, checked: value === "", onClick: () => choose("") });
  }
  const sectioned = groups && !cascadeItems;
  const emptyItem =
    emptyLabel !== undefined ? (
      <DropdownMenuItem
        onClick={() => props.multiple ? clearAll() : choose("")}
        icon={hasIcons ? null : undefined}
        active={props.multiple ? props.values.length === 0 : value === ""}
      >
        <span className="min-w-0 flex-1 break-words text-left">{emptyLabel}</span>
      </DropdownMenuItem>
    ) : null;
  return (
    <div ref={anchorRef} className={className || "w-52"}>
      <button
        type="button"
        disabled={!interactive}
        aria-label={iconOnly ? [ariaLabel, triggerLabel].filter(Boolean).join(" · ") : ariaLabel}
        data-tooltip={tooltip}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => { if (interactive) setOpen((prev) => !prev); }}
        className={
          variant === "pill"
            ? "theme-hover field-inset flex h-[31px] w-full items-center justify-between gap-2 rounded-pill border px-3 text-caption leading-none text-left transition-colors hover:border-strong disabled:opacity-40 disabled:cursor-not-allowed"
            : `theme-hover ${CONTROL_CLASSES} w-full flex items-center justify-between gap-3 text-left hover:border-strong`
        }
      >
        {iconOnly && selected?.icon ? (
          <span className="flex min-w-0 flex-1 justify-center text-primary">{selected.icon}</span>
        ) : (
          <span className={`min-w-0 truncate ${muted ? "text-muted" : "text-primary"}`}>
            {triggerLabel}
          </span>
        )}
        <ChevronDown size={variant === "pill" ? 12 : 14} className="text-muted flex-shrink-0" />
      </button>
      <DropdownMenu
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={anchorRef}
        align={align}
        side={side}
        matchWidth={!iconOnly && !multiple}
        keyboard={keyboard}
        padding={sectioned ? "none" : "default"}
        className={sectioned ? "min-w-[180px] pb-1" : multiple ? "min-w-[220px]" : undefined}
      >
        {cascadeItems && <MenuRows items={cascadeItems} exiting={!open} onClose={() => setOpen(false)} />}
        {!cascadeItems && emptyItem && (groups ? <div className="px-1 pt-1">{emptyItem}</div> : emptyItem)}
        {sectioned ? (
          <div ref={list => trackGroupHeadings(list)}>
            {groups.map(group => (
              <div key={group.label} className="relative">
                <div className="sticky top-0 z-10 px-3 pb-1 pt-3 text-caption font-medium text-tertiary">
                  {group.label}
                </div>
                <div className="px-1 [&>button]:scroll-mt-9">{group.options.map(renderOption)}</div>
              </div>
            ))}
          </div>
        ) : !cascadeItems && options?.map((option, index) =>
          index > 0 && option.dividerBefore ? (
            <Fragment key={option.value}>
              <DropdownMenuDivider />
              {renderOption(option)}
            </Fragment>
          ) : renderOption(option)
        )}
      </DropdownMenu>
    </div>
  );
}
