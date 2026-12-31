import { lazy, Suspense, useState, type ComponentProps } from "react";
import { BookOpen, CalendarDays, FileText, Folder, Pencil, Plus, Trash2 } from "lucide-react";
import Badge from "../components/Badge";
import Button from "../components/Button";
import ChipTabs from "../components/ChipTabs";
import CollectionField from "../components/CollectionField";
import CollectionIconPicker from "../components/CollectionIconPicker";
import CollectionMarker from "../components/CollectionMarker";
import CollectionLabel from "../components/CollectionLabel";
import { ColorSwatchPicker } from "../components/ColorPicker";
import DateCalendar from "../components/DateCalendar";
import DateField from "../components/DateField";
import DiamondRule, { ChapterMark } from "../components/DiamondRule";
import DisplayTitle from "../components/DisplayTitle";
import GlowBadge from "../components/GlowBadge";
import GrowthRankBadge from "../components/GrowthRankBadge";
import GrowthGradeMark from "../components/growth/GrowthGradeMark";
import GrowthDomainBadge from "../components/growth/GrowthDomainBadge";
import Input, { Textarea } from "../components/Input";
import MonthJump from "../components/MonthJump";
import NumberInput from "../components/NumberInput";
import NumericInput from "../components/NumericInput";
import PageControls from "../components/PageControls";
import PasswordInput from "../components/PasswordInput";
import SearchInput from "../components/SearchInput";
import SegmentedToggle from "../components/SegmentedToggle";
import SelectButton from "../components/SelectButton";
import TagInput from "../components/TagInput";
import ThemeOptions from "../components/ThemeOptions";
import { LoadingSurface, PendingContent } from "../components/TideLoader";
import { FolderPathField, LocationRow, SectionHeader, Select, SettingBlock, SettingRow, Slider, TextField, Toggle } from "../components/settings/controls";
import { TAG_COLORS, resolveTagColor } from "../lib/colors";
import { dateKey } from "../lib/dates";
import { LEVEL_GRADES } from "../lib/growth";
import { SEASON_RANKS } from "../shared/seasonRank";
import { Line, Sample, useCopy } from "./ShowcaseKit";

const MarkdownEditorField = lazy(() => import("../components/MarkdownEditorField"));

type Variant = NonNullable<ComponentProps<typeof Button>["variant"]>;
const iconSizes: Record<Variant, readonly string[]> = {
  primary: [], secondary: [], soft: ["icon-xs", "icon-sm"], plain: ["icon-sm"],
  ghost: ["icon-xs", "icon-sm"], danger: [], "ghost-danger": ["icon-sm"],
};
const variants = Object.keys(iconSizes) as Variant[];
const sizes = ["xs", "sm", "icon-xs", "icon-sm"] as const;

export function Buttons() {
  const { copy } = useCopy();
  const [state, setState] = useState("default");
  return (
    <Sample name={`Button · ${variants.length} × ${sizes.length}`} note={copy.buttonNote} tools={
      <SegmentedToggle value={state} onChange={setState} options={[
        { value: "default", label: copy.normalState }, { value: "active", label: copy.selected },
        { value: "disabled", label: copy.disabled },
      ]} />
    }>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[500px] text-left text-caption">
          <thead className="text-tertiary"><tr>
            {["variant", ...sizes].map(label => <th key={label} className="pb-3 font-mono font-normal">{label}</th>)}
          </tr></thead>
          <tbody>{variants.map(variant => (
            <tr key={variant}>
              <th className="pr-4 font-mono font-normal text-secondary">{variant}</th>
              {sizes.map(size => {
                const icon = size.startsWith("icon-");
                return <td key={size} className="py-2 pr-2">
                  {icon && !iconSizes[variant].includes(size) ? <span className="text-muted">—</span> :
                    <Button variant={variant} size={size} active={state === "active" && variant === "ghost"}
                      disabled={state === "disabled"} title={`${variant} · ${size}`}>
                      {!icon ? copy.button : variant === "ghost-danger" ? <Trash2 size={16} /> : <Plus size={size === "icon-xs" ? 14 : 16} />}
                    </Button>}
                </td>;
              })}
            </tr>
          ))}</tbody>
        </table>
      </div>
    </Sample>
  );
}

export function Badges() {
  const { copy, t } = useCopy();
  return <>
    <Sample name="Badge · neutral / outline / palette">
      <Line>
        <Badge>neutral</Badge><Badge variant="outline">outline</Badge>
        {TAG_COLORS.map(color => <Badge key={color.key} palette={color}>{t[`tagColor.${color.key}`]}</Badge>)}
      </Line>
    </Sample>
    <Sample name="GlowBadge · CollectionLabel · GrowthDomainBadge">
      <Line>
        <GlowBadge>accent</GlowBadge><GlowBadge tone="warning">warning</GlowBadge>
        <GlowBadge muted>muted</GlowBadge><GlowBadge palette={TAG_COLORS[1]}>palette</GlowBadge>
        <CollectionLabel collection={{ name: copy.collection, color: TAG_COLORS[0].bar }} />
        <GrowthDomainBadge color={TAG_COLORS[2].name}>{copy.research}</GrowthDomainBadge>
        <GrowthDomainBadge elevated>{copy.ocean}</GrowthDomainBadge>
      </Line>
    </Sample>
    <Sample name="GrowthGradeMark · text / chip / hero">
      <div className="space-y-4">
        <Line>{LEVEL_GRADES.map((g, i) => <GrowthGradeMark key={g} level={i + 1} showName />)}</Line>
        <Line>{LEVEL_GRADES.map((g, i) => <GrowthGradeMark key={g} level={i + 1} variant="chip" />)}</Line>
        <Line><GrowthGradeMark level={4} variant="hero" /><GrowthGradeMark level={6} variant="hero" /></Line>
      </div>
    </Sample>
    <Sample name="GrowthRankBadge">
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 xl:grid-cols-7">
        {SEASON_RANKS.map(({ key }, i) => <div key={key} className="text-center">
          <GrowthRankBadge index={i} stars={i % 4} className="mx-auto w-20 max-w-full" />
          <span className="text-meta text-tertiary">{t[`growth.rank.${key}`]}</span>
        </div>)}
      </div>
    </Sample>
  </>;
}

export function Typography() {
  const { copy } = useCopy();
  return <>
    <Sample name="DisplayTitle · s / l / xl">
      <div className="space-y-6">
        {(["s", "l", "xl"] as const).map((tier, i) => (
          <div key={tier} className="flex flex-wrap items-baseline gap-5">
            <code className="w-6 text-caption text-tertiary">{tier}</code>
            <DisplayTitle tier={tier} glowColor={TAG_COLORS[i].bar}>{[copy.sample, copy.entryTwo, "2026"][i]}</DisplayTitle>
          </div>
        ))}
      </div>
    </Sample>
    <Sample name="DiamondRule · ChapterMark">
      <div className="flex items-center gap-3"><DiamondRule /><ChapterMark />{copy.sample}<DiamondRule mirror /></div>
    </Sample>
    <Sample name="Tailwind">
      <div className="space-y-4">
        {["text-section", "text-body", "text-control", "text-caption", "text-meta"].map(size => (
          <div key={size} className="flex flex-wrap items-baseline gap-3">
            <code className="w-28 text-caption text-tertiary">{size}</code>
            <span className={size}>{copy.entryThree} · 0123456789</span>
          </div>
        ))}
      </div>
    </Sample>
  </>;
}

export function Inputs() {
  const { copy, t } = useCopy();
  const [markdown, setMarkdown] = useState(`## ${copy.sample}\n\n${copy.details}`);
  const [query, setQuery] = useState("");
  const [tags, setTags] = useState<string[]>([copy.ocean]);
  const [decimal, setDecimal] = useState("-3.5");
  const [integer, setInteger] = useState("24");
  const [number, setNumber] = useState<number | null>(70);
  const suggestions = [copy.ocean, copy.island, copy.research].map((name, i) => ({ name, count: 6 - i }));
  return <>
    <Sample name="Input · SearchInput · Textarea">
      <div className="grid gap-3 sm:grid-cols-2">
        <Input placeholder={copy.hint} aria-label={copy.title} />
        <Input defaultValue={copy.entryOne} aria-label={copy.sample} />
        <Input value={copy.disabled} disabled />
        <SearchInput value={query} onChange={setQuery} placeholder={copy.filter} aria-label={copy.filter} />
        <Textarea rows={3} defaultValue={copy.details} aria-label={copy.body} className="sm:col-span-2" />
      </div>
    </Sample>
    <Sample name="PasswordInput">
      <div className="grid gap-4 sm:grid-cols-2">
        <PasswordInput label={copy.password} autoComplete="new-password" />
        <PasswordInput label={copy.password} autoComplete="new-password" defaultValue="1234" error={copy.invalid} />
      </div>
    </Sample>
    <Sample name="NumericInput · NumberInput">
      <div className="grid gap-3 sm:grid-cols-2">
        <NumericInput value={integer} onChange={setInteger} aria-label="px" suffix="px" />
        <NumericInput value={decimal} onChange={setDecimal} allowDecimal allowNegative aria-label="°C" suffix="°C" />
        <NumericInput value={integer} onChange={setInteger} invalid aria-label={copy.error} />
        <NumberInput value={number} onChange={setNumber} min={0} max={100} allowEmpty suffix="%" placeholder="0–100" />
      </div>
    </Sample>
    <Sample name="TagInput" tools={<Button variant="ghost" size="xs" onClick={() => setTags([])}>{copy.clear}</Button>}>
      <TagInput tags={tags} onChange={setTags} suggestions={suggestions} placeholder={copy.tagHint} colorForTag={name => resolveTagColor(name)} />
    </Sample>
    <Sample name="MarkdownEditorField">
      <LoadingSurface className="min-h-36" scene="note" label={t["loading.note"]}>
        <Suspense fallback={<PendingContent />}>
          <MarkdownEditorField label={copy.body} value={markdown} onChange={setMarkdown} />
        </Suspense>
      </LoadingSurface>
    </Sample>
  </>;
}

export function Choices() {
  const { copy, t, titles } = useCopy();
  const [one, setOne] = useState("0");
  const [many, setMany] = useState(["0", "1"]);
  const [group, setGroup] = useState("0");
  const [color, setColor] = useState<string>(TAG_COLORS[0].bar);
  const [icon, setIcon] = useState("book");
  const [picking, setPicking] = useState(false);
  const [chip, setChip] = useState<number | null>(null);
  const icons = [BookOpen, FileText, CalendarDays];
  const options = titles.map((label, i) => ({ value: String(i), label, icon: <FileText size={14} /> }));
  const groups = [{ label: copy.ocean, options: options.slice(0, 2) }, { label: copy.island, options: options.slice(2) }];
  return <>
    <Sample name="SelectButton · default / pill / iconOnly / multiple / cascade">
      <div className="space-y-3">
        <Line>
          <SelectButton options={options} value={one} onChange={setOne} placeholder={copy.title} />
          <SelectButton groups={groups} value={one} onChange={setOne} emptyLabel={copy.clear} variant="pill" keyboard />
          <SelectButton options={options} value={one} onChange={setOne} iconOnly ariaLabel={copy.icon} />
          <SelectButton options={options} value="1" disabled onChange={setOne} />
        </Line>
        <Line>
          <SelectButton multiple options={options} values={many} onChangeMany={setMany} emptyLabel={copy.clear} placeholder={copy.title} />
          <SelectButton groups={groups} cascade value={one} onChange={setOne} placeholder={copy.title} />
        </Line>
      </div>
    </Sample>
    <Sample name="SegmentedToggle · ChipTabs">
      <div className="space-y-4">
        <div className="overflow-x-auto">
          <SegmentedToggle value={group} onChange={setGroup} label={copy.collection}
            options={options.map(({ label, value }) => ({ label, value }))} />
        </div>
        <SegmentedToggle stretch value={group} onChange={setGroup}
          options={options.map(({ value }, i) => ({ value, label: [copy.ocean, copy.island, copy.research][i], icon: icons[i], disabled: i === 2 }))} />
        <ChipTabs value={chip} onChange={setChip} allLabel={copy.all} collapse className="w-full"
          items={Array.from({ length: 20 }, (_, i) => ({
            key: i, label: `${copy.collection} ${i + 1}`, meta: String(i + 2),
            dot: TAG_COLORS[i % TAG_COLORS.length].bar, disabled: i === 2,
          }))} trailing={<Button size="icon-xs" variant="ghost" title={copy.clear} onClick={() => setChip(null)}><Folder size={14} /></Button>} />
      </div>
    </Sample>
    <Sample name="CollectionField · CollectionMarker · ColorSwatchPicker · CollectionIconPicker">
      <div className="space-y-4">
        <CollectionField label={copy.collection} value={group} onChange={setGroup} emptyLabel={copy.clear}
          options={titles.map((name, i) => ({ id: String(i), name, color: i ? TAG_COLORS[i].bar : color, icon: i ? "" : icon }))} />
        <Line>
          <CollectionMarker icon={icon} color={color} />
          <CollectionLabel collection={{ name: titles[0], color }} />
          <Button size="xs" variant="secondary" onClick={() => setPicking(true)}><Pencil size={14} />{t["collections.chooseIcon"]}</Button>
        </Line>
        <ColorSwatchPicker value={color} clearable onChange={setColor} />
      </div>
      <CollectionIconPicker open={picking} value={icon} onClose={() => setPicking(false)}
        onPick={next => { setIcon(next); setPicking(false); }} />
    </Sample>
  </>;
}

export function Dates() {
  const { copy } = useCopy();
  const [date, setDate] = useState(() => dateKey(new Date()));
  const [other, setOther] = useState("");
  const [month, setMonth] = useState("2026-05");
  const [page, setPage] = useState(2);
  const months = Array.from({ length: 18 }, (_, i) => ({
    month: `${2026 - Math.floor(i / 12)}-${String(12 - i % 12).padStart(2, "0")}`, count: i + 2,
  }));
  return <>
    <Sample name="DateField · CalendarPopover">
      <Line>
        <DateField value={date} onChange={setDate} allowClear />
        <DateField value={other} onChange={setOther} allowClear={false} placeholder={copy.required} />
      </Line>
    </Sample>
    <Sample name="DateCalendar · MonthJump">
      <div className="grid gap-8 lg:grid-cols-2">
        <DateCalendar value={date || null} onChange={setDate} />
        <div className="space-y-4">
          <Line><span className="text-caption text-tertiary">{copy.month}</span>
            <MonthJump months={months} current={month} compact={false} label={key => key} jump={setMonth} />
            <MonthJump months={months} current={month} compact label={key => key} jump={setMonth} /></Line>
          <DateCalendar key={month} value={month + "-01"} onMonthSelect={(year, m) => setMonth(`${year}-${String(m + 1).padStart(2, "0")}`)} />
        </div>
      </div>
    </Sample>
    <Sample name="PageControls">
      <Line><PageControls page={page} pages={8} onChange={setPage} /></Line>
    </Sample>
  </>;
}

export function Settings() {
  const { copy, titles } = useCopy();
  const [on, setOn] = useState(true);
  const [selected, setSelected] = useState("0");
  const [text, setText] = useState(copy.sample);
  const [amount, setAmount] = useState(60);
  const path = `Island / ${copy.ocean} / ${text}`;
  return <>
    <Sample name="SectionHeader · SettingRow · SettingBlock" note={copy.settingsNote}>
      <SectionHeader title={copy.settings} description={copy.details} />
      <SettingRow label="Toggle"><Line>
        <Toggle checked={on} onChange={setOn} /><Toggle checked={false} onChange={setOn} disabled />
      </Line></SettingRow>
      <SettingRow label="Select">
        <Select value={selected} options={titles.map((label, i) => ({ value: String(i), label }))} onChange={setSelected} />
      </SettingRow>
      <SettingRow label="TextField"><TextField value={text} onCommit={setText} placeholder={copy.hint} /></SettingRow>
      <SettingRow label="NumberInput">
        <NumberInput value={amount} min={0} max={100} suffix="%" onChange={v => v !== null && setAmount(v)} />
      </SettingRow>
      <SettingBlock label="Slider">
        <Slider value={amount} min={0} max={100} step={1} onChange={setAmount} format={v => `${v}%`} />
      </SettingBlock>
    </Sample>
    <Sample name="LocationRow · LocationPath · FolderPathField">
      <LocationRow label={copy.path} path={path} badges={<Badge>{copy.local}</Badge>} />
      <SettingBlock label={copy.collection}><FolderPathField value={path} placeholder="—" /></SettingBlock>
    </Sample>
    <Sample name="ThemeOptions · ThemePickerButton"><ThemeOptions /></Sample>
  </>;
}
