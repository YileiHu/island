import { useState } from "react";
import { FileText, RotateCcw } from "lucide-react";
import Button from "../components/Button";
import Collapse from "../components/Collapse";
import ConfirmDialog from "../components/ConfirmDialog";
import DataIssueIndicator, { DataIssueDetails, IssueDot, IssueHint } from "../components/DataIssueIndicator";
import FlipList from "../components/FlipList";
import Input from "../components/Input";
import IssueFilePlaceholder from "../components/IssueFilePlaceholder";
import Modal from "../components/Modal";
import { ObjectFacts, ObjectFieldGrid, PropertyPath } from "../components/ObjectInfoDialog";
import PromptModal from "../components/PromptModal";
import PropertyShell from "../components/PropertyShell";
import RenameModal, { RenameButton } from "../components/RenameModal";
import RetryNotice from "../components/RetryNotice";
import WindowNotice from "../components/WindowNotice";
import { SettingBlock } from "../components/settings/controls";
import { useToast } from "../lib/toast";
import { Line, Sample, useCopy } from "./ShowcaseKit";

export function Dialogs() {
  const { copy, t, titles } = useCopy();
  const [size, setSize] = useState<"sm" | "md" | "lg">("md");
  const [dialog, setDialog] = useState("");
  const [title, setTitle] = useState(copy.sample);
  const toast = useToast();
  const close = () => setDialog("");
  const path = `Island/${copy.island}/${title}.md`;
  return <>
    <Sample name="Modal · ScrollFade" note={copy.dialogHint}>
      <Line>
        {(["sm", "md", "lg"] as const).map(value =>
          <Button key={value} variant="secondary" onClick={() => { setSize(value); setDialog("modal"); }}>Modal · {value}</Button>)}
      </Line>
      <Modal open={dialog === "modal"} title={title} size={size} icon={FileText} onClose={close}
        footer={<Button onClick={close}>{copy.confirm}</Button>}>
        <div className="space-y-4 text-body text-secondary">
          {Array.from({ length: size === "lg" ? 18 : size === "md" ? 3 : 1 }, (_, i) => (
            <div key={i}>
              <h3 className="mb-1 font-medium text-primary">{i + 1} · {titles[i % titles.length]}</h3>
              <p>{copy.details}</p>
            </div>
          ))}
        </div>
      </Modal>
    </Sample>
    <Sample name="ConfirmDialog · PromptModal · RenameModal">
      <Line>
        <Button variant="secondary" size="xs" onClick={() => setDialog("default")}>Confirm · default</Button>
        <Button variant="danger" size="xs" onClick={() => setDialog("danger")}>Confirm · danger</Button>
        <Button variant="soft" size="xs" onClick={() => setDialog("prompt")}>PromptModal</Button>
        <span className="max-w-full truncate text-body text-secondary">{title}</span>
        <RenameButton onClick={() => setDialog("rename")} />
      </Line>
      <ConfirmDialog open={dialog === "default" || dialog === "danger"} variant={dialog === "danger" ? "danger" : "default"}
        message={dialog === "danger" ? copy.removeConfirm : copy.confirmText} onClose={close}
        confirmLabel={dialog === "danger" ? copy.remove : copy.confirm}
        onConfirm={async () => {
          await new Promise(resolve => window.setTimeout(resolve, 600));
          toast(copy.completed, "success");
        }} />
      <PromptModal open={dialog === "prompt"} title={copy.title} placeholder={copy.hint}
        onSubmit={setTitle} onClose={close} submitLabel={t["common.save"]} />
      <RenameModal open={dialog === "rename"} initialValue={title} onSubmit={setTitle} onClose={close} />
    </Sample>
    <Sample name="PropertyShell · PropertyPath · ObjectFieldGrid · ObjectFacts">
      <Button variant="secondary" onClick={() => setDialog("property")}>{t["properties.note"]}</Button>
      {dialog === "property" && <PropertyShell title={t["properties.note"]} kind="note" address={title} close={close}>
        <ObjectFieldGrid>
          <SettingBlock label={copy.title}><Input value={title} readOnly /></SettingBlock>
          <SettingBlock label={copy.collection}><Input value={copy.island} readOnly /></SettingBlock>
        </ObjectFieldGrid>
        <PropertyPath path={path} />
        <ObjectFacts title={t["properties.basic"]} summary="Markdown" facts={[[copy.title, title], [copy.time, "2026-12-31"]]} />
      </PropertyShell>}
    </Sample>
  </>;
}

export function Feedback() {
  const { copy, t } = useCopy();
  const toast = useToast();
  const [details, setDetails] = useState(false);
  const [failed, setFailed] = useState(true);
  const [notice, setNotice] = useState(false);
  const path = `Island/${copy.island}/${copy.sample}.md`;
  return <>
    <Sample name="Toast · TooltipLayer">
      <Line>
        {(["default", "success", "error", "info"] as const).map((type, i) =>
          <Button size="xs" variant="secondary" key={type} title={copy[type === "error" ? "error" : "completed"]}
            onClick={() => toast([copy.sample, copy.completed, copy.error, copy.details][i], type)}>{type}</Button>)}
        <Button size="xs" variant="soft" onClick={() => toast(copy.removed, { type: "info",
          action: { label: t["common.undo"], onClick: () => toast(copy.completed, "success") } })}>{t["common.undo"]}</Button>
      </Line>
    </Sample>
    <Sample name="DataIssueIndicator · IssueDot · IssueHint · DataIssueDetails"
      tools={<Button variant="secondary" size="xs" onClick={() => setDetails(true)}>{copy.open}</Button>}>
      <div className="space-y-4">
        <Line><IssueDot />
          {(["missing", "invalid", "locked", "offline", "incomplete"] as const).map(reason =>
            <DataIssueIndicator key={reason} reason={reason} />)}
        </Line>
        <IssueHint reason="missing" extraReasons={["offline"]} hint={t["properties.missing"]} />
        {details && <DataIssueDetails kind="note" reason="missing" subject={copy.sample} onClose={() => setDetails(false)}
          recheck={() => { setDetails(false); toast(copy.completed, "success"); }}>
          <IssueHint reason="missing" hint={t["properties.missing"]} />
          <PropertyPath path={path} compare={`Island/${copy.ocean}/${copy.sample}.md`} />
        </DataIssueDetails>}
      </div>
    </Sample>
    <Sample name="IssueFilePlaceholder · RetryNotice">
      <div className="mb-4 grid grid-cols-3 gap-3">
        {(["unreadable", "missing", "unsupported"] as const).map(reason => (
          <div key={reason} className="issue-tile-outline h-32 rounded-control bg-base"><IssueFilePlaceholder reason={reason} /></div>
        ))}
      </div>
      {failed ? <RetryNotice message={copy.error} onRetry={() => setFailed(false)} />
        : <Button variant="plain" size="xs" onClick={() => setFailed(true)}><RotateCcw size={13} />{copy.reset}</Button>}
    </Sample>
    <Sample name="WindowNotice · IslandHorizon">
      <Button variant="secondary" onClick={() => setNotice(true)}>{copy.notice}</Button>
      <Modal open={notice} variant="media" scrollFade={false} title={copy.notice} onClose={() => setNotice(false)}>
        <div className="h-full [&>main]:h-full">
          <WindowNotice title={copy.notice} message={copy.details}>
            <Button className="mt-4" onClick={() => setNotice(false)}>{copy.close}</Button>
          </WindowNotice>
        </div>
      </Modal>
    </Sample>
  </>;
}

export function Motion() {
  const { t } = useCopy();
  const [open, setOpen] = useState(true);
  const [reverse, setReverse] = useState(false);
  const [slow, setSlow] = useState(false);
  const [replay, setReplay] = useState(0);
  const [removed, setRemoved] = useState(false);
  const rows = ["press", "fast", "base", "slow", "emphasis"].filter(token => !removed || token !== "base");
  return (
    <Sample name="Collapse · FlipList · motion-fade" note={t["settings.motionDesc"]}>
      <Line>
        <Button size="xs" variant="secondary" onClick={() => setOpen(!open)}>{t["motion.expand"]}</Button>
        <Button size="xs" variant="secondary" onClick={() => setReverse(!reverse)}>{t["motion.reorder"]}</Button>
        <Button size="xs" variant="secondary" onClick={() => setRemoved(!removed)}>
          {removed ? t["common.undo"] : t["common.remove"]} · base
        </Button>
        <Button size="xs" variant="ghost" active={slow} aria-pressed={slow} onClick={() => { setSlow(!slow); setReplay(replay + 1); }}>
          {slow ? "0.25×" : "1×"}
        </Button>
        <Button size="xs" onClick={() => setReplay(replay + 1)}>{t["motion.replay"]}</Button>
      </Line>
      <Collapse open={open}>
        <FlipList className="space-y-5 pt-6">
          {(reverse ? rows.reverse() : rows).map(token => (
            <li key={token} data-flip-id={token} data-flip-exit="" className="flex items-center gap-3">
              <code className="w-32 text-caption">--dur-{token}</code>
              <span key={replay} className="motion-fade h-3 flex-1 rounded-pill bg-accent"
                style={{ animationDuration: `calc(var(--dur-${token}) * ${slow ? 4 : 1})` }} />
            </li>
          ))}
        </FlipList>
      </Collapse>
    </Sample>
  );
}
