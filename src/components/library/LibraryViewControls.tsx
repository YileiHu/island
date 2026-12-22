import { useCallback, useMemo, useState } from "react";
import { Eye, Grid2X2, List, GalleryHorizontal, type LucideIcon } from "lucide-react";
import { useT } from "../../i18n";
import { menuGroups } from "../../lib/menuGroups";
import SelectButton from "../SelectButton";
import Button from "../Button";
import { DropdownMenu } from "../DropdownMenu";
import { MenuRows, type MenuItem } from "../MenuRows";
import { useMenuAnchor } from "./LibraryImport";
import { defaults, layouts, listColumns, readLayout, readDisplay, type Display, type Layout } from "./galleryLayout";

const layoutIcons = { grid: Grid2X2, justified: GalleryHorizontal, list: List };

export function LibraryViewControls({ preference, inCollection, starredOnly, onStarredOnly }: {
  preference: ReturnType<typeof useLayoutPreference>;
  inCollection: boolean;
  starredOnly?: boolean;
  onStarredOnly?: () => void;
}) {
  const { t } = useT();
  const { mode, display, change, pdf } = preference;
  return <>
    <LibraryIconSelect label={t["gallery.layout.layout"]} value={mode}
      options={layouts.filter(value => !pdf || value !== "justified")
        .map(value => ({ value, label: t[`gallery.layout.${value}`], icon: layoutIcons[value] }))}
      onChange={preference.choose} />
    <DisplayMenu inCollection={inCollection} mode={mode} display={display} change={change} pdf={pdf}
      starredOnly={starredOnly} onStarredOnly={onStarredOnly} />
  </>;
}

export function LibraryIconSelect({ label, value, options, onChange }: {
  label: string;
  value: string;
  options: { value: string; label: string; icon: LucideIcon }[];
  onChange: (value: string) => void;
}) {
  return <SelectButton iconOnly variant="pill" className="w-16" align="right" keyboard
    ariaLabel={label} value={value} onChange={onChange}
    options={options.map(({ icon: Icon, ...option }) => ({
      ...option, title: `${label} · ${option.label}`, icon: <Icon size={16} />,
    }))} />;
}

function DisplayMenu({ display, mode, change, pdf, inCollection, starredOnly, onStarredOnly }: {
  display: Display;
  mode: Layout;
  change: (patch: Partial<Display>) => void;
  pdf: boolean;
  inCollection: boolean;
  starredOnly?: boolean;
  onStarredOnly?: () => void;
}) {
  const { t } = useT();
  const { anchor, open, close, toggle } = useMenuAnchor();
  const option = (key: string, label: string, checked: boolean, click: () => void): MenuItem => ({
    label, checked, onClick: click,
  });
  const header = (label: string): MenuItem => ({ label, header: true });
  const pdfLabels = {
    progress: t["properties.progress"],
    pages: t["pdf.sortPages"],
    bytes: t["gallery.layout.bytes"],
    modified: t["pdf.sortModified"],
    labels: mode === "list" ? t["gallery.layout.collection"] : t["gallery.layout.labels"],
  };
  const groups: MenuItem[][] = pdf ? [[
    header(mode === "list" ? t["gallery.layout.columns"] : t["gallery.layout.info"]),
    ...(["progress", "pages", "bytes", "modified", "labels"] as const)
      .filter(key => !(key === "labels" && inCollection) && !(key === "progress" && mode !== "list"))
      .map(key => option(key, pdfLabels[key], display[key], () => change({ [key]: !display[key] }))),
  ]] : mode === "list"
    ? [[
        header(t["gallery.layout.columns"]),
        ...listColumns.filter(key => !inCollection || key !== "collection").map(key => {
          const checked = display.columns.includes(key);
          const label = key === "captured" ? t["gallery.date"] : key === "imported" ? t["gallery.importedAt"] : t[`gallery.layout.${key}`];
          return option(key, label, checked, () => change({
            columns: checked ? display.columns.filter(col => col !== key) : [...display.columns, key],
          }));
        }),
      ]]
    : [
        [
          header(t["gallery.layout.info"]),
          ...(["titles", "labels", "pixels", "bytes"] as const).filter(key => !inCollection || key !== "labels").map(key =>
            option(key, t[`gallery.layout.${key}`], display[key], () => change({ [key]: !display[key] }))),
        ],
        [
          header(t["gallery.layout.thumbnail"]),
          ...(mode === "grid" ? [option("crop", t["gallery.layout.crop"], display.crop, () => change({ crop: !display.crop }))] : []),
          option("compact", t["gallery.layout.compact"], display.compact, () => change({ compact: !display.compact })),
        ],
      ];
  const items = menuGroups(
    onStarredOnly ? [{ label: t["gallery.starredOnly"], checked: starredOnly, onClick: onStarredOnly }] : [],
    ...groups,
    [{ label: t["gallery.layout.reset"], onClick: () => { change(viewDefaults(mode, pdf)); close(); } }],
  );
  return <span ref={anchor} className="inline-flex">
    <Button variant="ghost" size="icon-sm" title={t["gallery.layout.display"]} aria-expanded={open}
      aria-haspopup="menu" onClick={toggle}><Eye size={16} /></Button>
    <DropdownMenu open={open} onClose={close} anchorRef={anchor} align="right" keyboard className="min-w-[180px]">
      <MenuRows items={items} onClose={close} closeOnSelect={false} />
    </DropdownMenu>
  </span>;
}

function viewDefaults(mode: Layout, pdf: boolean) {
  return pdf ? { ...defaults[mode], labels: true, bytes: true, pages: true, modified: mode === "list" } : defaults[mode];
}

export function useLayoutPreference(key: string, pdf = false) {
  const [choice, setChoice] = useState<{ key: string; mode: Layout }>();
  const requested = useMemo(() => choice?.key === key ? choice.mode : readLayout(key), [choice, key]);
  const mode = pdf && requested === "justified" ? "grid" : requested;
  const storage = key + ":" + mode;
  const [saved, setSaved] = useState<{ storage: string; value: Display }>();
  const display = useMemo(() => saved?.storage === storage ? saved.value : readDisplay(storage, mode, viewDefaults(mode, pdf)), [storage, saved, mode, pdf]);
  const choose = useCallback((value: string) => {
    const next = layouts.find(m => m === value);
    if (!next) return;
    localStorage.setItem(key, next);
    setChoice({ key, mode: next });
  }, [key]);
  const change = useCallback((patch: Partial<Display>) => {
    const value = { ...display, ...patch };
    localStorage.setItem(storage, JSON.stringify(value));
    setSaved({ storage, value });
  }, [display, storage]);
  return useMemo(() => ({ mode, display, choose, change, pdf }), [mode, display, choose, change, pdf]);
}
