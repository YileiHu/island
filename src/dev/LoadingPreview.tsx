import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, CircleAlert, FileText, RotateCcw, Waves } from "lucide-react";
import Button from "../components/Button";
import EmptyState from "../components/EmptyState";
import SplashScreen from "../components/SplashScreen";
import "../components/splash.css";
import ItemRow from "../components/ItemRow";
import SelectButton from "../components/SelectButton";
import { SkeletonRows } from "../components/Skeleton";
import Spinner from "../components/Spinner";
import { useT } from "../i18n";
import en from "./i18n/en";
import zh from "./i18n/zh";
import RefreshBar from "../components/RefreshBar";
import { Tide } from "../components/TideLoader";
import { useTidePhase } from "../lib/useTidePhase";
import "./loadingPreview.css";

function useCopy() {
  const { lang, t } = useT();
  return { copy: lang === "zh" ? zh : en, t };
}

function Panel({ title, tools, children }: { title: string; tools?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-card border border-line/60 bg-surface">
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 px-4 py-2">
        <h3 className="text-control font-medium text-secondary">{title}</h3>
        {tools}
      </div>
      {children}
    </div>
  );
}

function Lighthouse() {
  const { t, copy } = useCopy();
  const [run, setRun] = useState(0);
  return (
    <Panel title={copy.startup} tools={
      <Button size="xs" variant="ghost" onClick={() => setRun(n => n + 1)}>
        <RotateCcw size={13} />{copy.replay}
      </Button>
    }>
      <div key={run} className={`flex min-h-64 flex-1 flex-col items-center justify-center bg-base px-6 pb-5 ${run ? "demo-splash-replay" : ""}`}>
        <SplashScreen tagline={t["splash.tagline"]} />
      </div>
    </Panel>
  );
}

const waits = { loop: 0, instant: 80, short: 350, normal: 1800, slow: 4500, long: 10000, failure: 1800 };
type Wait = keyof typeof waits;
type Result = "ready" | "failed" | "cancelled";

function SimulatedLoad({ wait, width, label }: { wait: Wait; width: number; label: string }) {
  const { copy, t } = useCopy();
  const [result, setResult] = useState<Result | null>(null);
  const [retry, setRetry] = useState(false);
  const stage = useTidePhase(wait !== "loop" && !result);
  const phase = result ?? (wait === "loop" ? "label" : stage);
  useEffect(() => {
    if (wait === "loop" || result) return;
    const timer = window.setTimeout(() => setResult(wait === "failure" && !retry ? "failed" : "ready"), waits[wait]);
    return () => window.clearTimeout(timer);
  }, [wait, retry, result]);

  if (phase === "blank") return null;
  if (phase === "failed") return (
    <EmptyState size="module" fill icon={<CircleAlert className="text-warning" size={24} />} title={copy.failed}
      cta={{ label: t["pdf.retry"], onClick: () => { setResult(null); setRetry(true); } }} />
  );
  if (phase === "ready" || phase === "cancelled") return (
    <div className="pane-enter flex items-center gap-2 text-control text-secondary">
      {phase === "ready" && <Check size={18} className="text-success" />}{copy[phase]}
    </div>
  );
  return (
    <div className="flex flex-col items-center gap-3 text-center text-caption text-tertiary">
      <Tide width={width} />
      <div className="min-h-5">{phase === "wave" ? null : phase === "label" ? label : copy[phase]}</div>
      {phase === "waiting" && (
        <Button size="xs" variant="secondary" onClick={() => setResult("cancelled")}>{t["insert.cancel"]}</Button>
      )}
    </div>
  );
}

function TideStudio() {
  const { copy, t } = useCopy();
  const [scene, setScene] = useState("pdf");
  const [wait, setWait] = useState<Wait>("loop");
  const [run, setRun] = useState(0);
  const scenes = [
    { value: "module", label: copy.module, message: t["loading.default"], width: 48 },
    { value: "note", label: t["insert.note"], message: t["loading.note"], width: 36 },
    { value: "pdf", label: t["insert.pdf"], message: t["pdf.reader.loading"], width: 36 },
    { value: "canvas", label: t["insert.canvas"], message: t["canvas.loading"], width: 36 },
    { value: "diary", label: t["growth.view.diary"], message: t["loading.diary"], width: 36 },
    { value: "dialog", label: copy.dialog, message: t["loading.default"], width: 30 },
  ];
  const current = scenes.find(item => item.value === scene)!;
  const options = (Object.keys(waits) as Wait[]).map(value => {
    const ms = waits[value];
    return { value, label: ms ? `${copy[value]} · ${ms < 1000 ? ms + " ms" : ms / 1000 + " s"}` : copy[value] };
  });
  return (
    <Panel title={copy.tide} tools={
      <div className="flex flex-wrap items-center gap-2">
        <SelectButton variant="pill" keyboard className="w-28" ariaLabel={copy.scene}
          value={scene} options={scenes} onChange={setScene} />
        <SelectButton variant="pill" keyboard className="w-44" ariaLabel={copy.duration}
          value={wait} options={options} onChange={value => setWait(value as Wait)} />
        <Button size="icon-sm" variant="ghost" title={copy.replay} aria-label={copy.replay} onClick={() => setRun(n => n + 1)}>
          <RotateCcw size={15} />
        </Button>
      </div>
    }>
      <div role="status" className="flex min-h-52 flex-1 items-center justify-center bg-base px-6">
        <SimulatedLoad key={`${scene}-${wait}-${run}`} wait={wait} width={current.width} label={current.message} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-meta text-muted">
        <span className="min-w-40 flex-1">{copy.timing}</span>
        <code>{current.width} × {current.width * 2 / 3} · 1.6 s</code>
      </div>
    </Panel>
  );
}

function RefreshSample() {
  const { copy } = useCopy();
  const [progress, setProgress] = useState<number | null>(null);
  const running = progress !== null && progress < 100;
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setProgress(n => n === null ? null : Math.min(100, n + 5)), 160);
    return () => window.clearInterval(timer);
  }, [running]);
  return (
    <Panel title={copy.refresh} tools={
      <Button size="xs" variant="ghost" onClick={() => setProgress(progress === null ? 0 : null)}>
        {progress === null ? copy.progress : copy.indeterminate}
      </Button>
    }>
      <RefreshBar label={copy.refresh} progress={progress} />
      <div className="p-3">
        {[copy.entryOne, copy.entryTwo, copy.entryThree].map((title, i) => (
          <ItemRow key={i} title={title} leading={<FileText size={14} className="text-muted" />}
            meta={<span className="text-meta tabular-nums text-muted">{i === 0 && progress !== null ? progress + "%" : `12/0${6 - i}`}</span>} />
        ))}
      </div>
    </Panel>
  );
}

function SaveSample() {
  const { copy, t } = useCopy();
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const timer = window.setTimeout(() => setState(state === "saving" ? "saved" : "idle"), state === "saving" ? 1800 : 1200);
    return () => window.clearTimeout(timer);
  }, [state]);
  return (
    <Panel title={copy.action} tools={<code className="text-meta text-muted">14 px · 0.9 s</code>}>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-5 pb-5 pt-3">
        <Button size="sm" disabled={state === "saving"} className="min-w-28" onClick={() => setState("saving")}>
          {state === "saving" ? <><Spinner size={14} />{t["editor.saving"]}</>
            : state === "saved" ? <><Check size={14} />{t["settings.saved"]}</> : t["resources.save"]}
        </Button>
        <p className="text-center text-caption text-muted">{copy.saveHint}</p>
      </div>
    </Panel>
  );
}

export default function LoadingPreview() {
  const { copy } = useCopy();
  const root = useRef<HTMLElement>(null);
  const [still, setStill] = useState(false);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    if (root.current) observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  return (
    <section ref={root} id="loading" className="scroll-mt-24 space-y-4" data-still={still} data-offscreen={!visible}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-section font-semibold text-primary">
            <Waves size={19} className="text-[var(--accent-text)]" />{copy.title}
          </h2>
          <p className="mt-1 text-caption text-muted">{copy.intro}</p>
        </div>
        <Button variant="ghost" size="xs" active={still} aria-pressed={still} onClick={() => setStill(value => !value)}>
          {still && <Check size={13} />}{copy.still}
        </Button>
      </div>
      <div className="grid gap-4 lg:grid-cols-[2fr_3fr]">
        <Lighthouse />
        <TideStudio />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Panel title={copy.list} tools={<code className="text-meta text-muted">Skeleton · 1.6 s</code>}>
          <SkeletonRows count={3} className="px-2 py-3" />
        </Panel>
        <RefreshSample />
        <SaveSample />
      </div>
    </section>
  );
}
