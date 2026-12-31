import { useEffect, useState } from "react";
import { Check, CircleAlert, FileText, RotateCcw } from "lucide-react";
import Button from "../components/Button";
import EmptyState from "../components/EmptyState";
import ImportProgress from "../components/ImportProgress";
import ItemRow from "../components/ItemRow";
import SaveStatus from "../components/SaveStatus";
import SelectButton from "../components/SelectButton";
import { Skeleton, SkeletonRows } from "../components/Skeleton";
import Spinner from "../components/Spinner";
import SplashScreen from "../components/SplashScreen";
import { LoadingArtwork, LoadingSurface, Tide, type LoadingScene } from "../components/TideLoader";
import { useAnimatedMount } from "../lib/useAnimatedMount";
import { useReducedMotion } from "../lib/useReducedMotion";
import { Line, Sample, useCopy } from "./ShowcaseKit";
import "../components/splash.css";
import "./loadingPreview.css";

function SampleNotes() {
  const { titles } = useCopy();
  return titles.map((title, i) => (
    <ItemRow key={i} title={title} leading={<FileText size={14} className="text-muted" />}
      meta={<span className="text-meta tabular-nums text-muted">{`12/0${6 - i}`}</span>} />
  ));
}

function StartupReplay({ play }: { play: boolean }) {
  const { t } = useCopy();
  const [loading, setLoading] = useState(true);
  const { mounted, exiting } = useAnimatedMount(loading, "slow");
  useEffect(() => {
    if (!play) return;
    const timer = window.setTimeout(() => setLoading(false), 3000);
    return () => window.clearTimeout(timer);
  }, [play]);
  return (
    <div className="relative flex h-80 items-center justify-center overflow-hidden rounded-card border border-line bg-base">
      <div aria-hidden={loading} className="w-full max-w-lg px-6">
        <SampleNotes />
      </div>
      {mounted && (
        <div aria-hidden={exiting} className={`absolute inset-0 transition-opacity duration-slow ease-in-out ${exiting ? "opacity-0" : ""}`}>
          <SplashScreen brand={t["nav.brand"]} tagline={t["splash.tagline"]} />
        </div>
      )}
    </div>
  );
}

function StartupChart() {
  const { copy } = useCopy();
  const [run, setRun] = useState(0);
  return (
    <Sample name={`SplashScreen · ${copy.homeward}`} note={copy.startup} tools={
      <Button size="xs" variant="secondary" onClick={() => setRun(n => n + 1)}>
        <RotateCcw size={13} />{copy.replay}
      </Button>
    }>
      <StartupReplay key={run} play={run > 0} />
    </Sample>
  );
}

const waits = { loop: 0, instant: 80, short: 350, normal: 1800, slow: 4500, long: 10000, failure: 1800 };
type Wait = keyof typeof waits;
type Result = "ready" | "failed";

interface Scene {
  key: LoadingScene;
  label: string;
  message: string;
  name: string;
}

function SimulatedLoad({ wait, scene }: { wait: Wait; scene: Scene }) {
  const { copy, t } = useCopy();
  const [result, setResult] = useState<Result | null>(null);
  const [retry, setRetry] = useState(false);
  useEffect(() => {
    if (wait === "loop" || result) return;
    const timer = window.setTimeout(() => setResult(wait === "failure" && !retry ? "failed" : "ready"), waits[wait]);
    return () => window.clearTimeout(timer);
  }, [wait, retry, result]);

  if (wait === "loop") return (
    <div className="flex h-56 flex-col items-center justify-center gap-3">
      <div><LoadingArtwork scene={scene.key} /></div>
      <span className="text-caption text-tertiary">{scene.message}</span>
    </div>
  );
  return (
    <LoadingSurface pending={!result} scene={scene.key} label={scene.message}
      className="h-56" contentClassName="flex h-full flex-col items-center justify-center">
      {result === "failed" ? (
        <EmptyState size="module" fill icon={<CircleAlert className="text-warning" size={24} />} title={copy.failed}
          cta={{ label: t["pdf.retry"], onClick: () => { setResult(null); setRetry(true); } }} />
      ) : result === "ready" && (
        <div className="w-full max-w-md">
          <div role="status" className="mb-2 flex items-center gap-2 px-2 text-caption text-secondary">
            <Check size={14} className="text-success" />{copy.ready}
          </div>
          <SampleNotes />
        </div>
      )}
    </LoadingSurface>
  );
}

function TideStudio() {
  const { copy, t } = useCopy();
  const [scene, setScene] = useState<LoadingScene>("module");
  const [wait, setWait] = useState<Wait>("loop");
  const [run, setRun] = useState(0);
  const scenes: Scene[] = [
    { key: "module", label: copy.module, message: t["loading.default"],
      name: copy.lookout },
    { key: "note", label: t["insert.note"], message: t["loading.note"],
      name: copy.writing },
    { key: "pdf", label: t["insert.pdf"], message: t["pdf.reader.loading"],
      name: copy.pages },
    { key: "canvas", label: t["insert.canvas"], message: t["canvas.loading"],
      name: copy.chart },
    { key: "diary", label: t["growth.view.diary"], message: t["loading.diary"],
      name: copy.journal },
    { key: "dialog", label: copy.dialog, message: t["loading.default"],
      name: copy.sail },
  ];
  const current = scenes.find(item => item.key === scene)!;
  const options = (Object.keys(waits) as Wait[]).map(value => {
    const ms = waits[value];
    return { value, label: ms ? `${copy[value]} · ${ms < 1000 ? ms + " ms" : ms / 1000 + " s"}` : copy[value] };
  });
  return (
    <Sample name={`LoadingSurface · ${current.name}`} note={copy.timing} tools={
      <div className="flex items-center gap-2">
        <SelectButton variant="pill" keyboard className="w-44" ariaLabel={copy.duration}
          value={wait} options={options} onChange={value => setWait(value as Wait)} />
        <Button size="xs" variant="secondary" onClick={() => setRun(n => n + 1)}>
          <RotateCcw size={13} />{copy.replay}
        </Button>
      </div>
    }>
      <SelectButton variant="pill" keyboard className="w-44" ariaLabel={copy.scene}
        value={scene} options={scenes.map(({ key, label }) => ({ value: key, label }))}
        onChange={value => setScene(value as LoadingScene)} />
      <div className="mt-3 rounded-control bg-base">
        <SimulatedLoad key={`${scene}-${wait}-${run}`} wait={wait} scene={current} />
      </div>
    </Sample>
  );
}

function SkeletonSample() {
  const { copy } = useCopy();
  const [layout, setLayout] = useState("rows");
  const boards = layout === "boards";
  const options = [
    { value: "rows", label: copy.rows },
    { value: "covers", label: copy.covers },
    { value: "boards", label: copy.boards },
  ];
  return (
    <Sample name="Skeleton · SkeletonRows" note={copy.list} tools={
      <SelectButton variant="pill" keyboard className="w-48" ariaLabel={copy.layout}
        options={options} value={layout} onChange={setLayout} />
    }>
      {layout === "rows" ? <SkeletonRows count={3} className="px-3 pb-3" /> : (
        <div aria-hidden className="mx-auto grid w-full max-w-lg grid-cols-3 gap-4 px-5 pb-5 pt-2">
          {[0, 1, 2].map(index => (
            <div key={index}>
              <Skeleton shape={boards ? "board" : "cover"}
                className={`relative w-full rounded-control ${boards ? "aspect-[16/10]" : "aspect-[3/4]"}`} />
              <Skeleton shape="line" className="mt-2 h-3 w-4/5" />
              <Skeleton shape="line" className="mt-1.5 h-2.5 w-2/5" />
            </div>
          ))}
        </div>
      )}
    </Sample>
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
    <Sample name="RefreshBar · ImportProgress" note={copy.refresh} tools={
      <Button size="xs" variant="secondary" onClick={() => setProgress(progress === null ? 0 : null)}>
        {progress === null ? copy.progress : copy.indeterminate}
      </Button>
    }>
      <ImportProgress headline={copy.entryTwo} progress={progress} />
      <SampleNotes />
    </Sample>
  );
}

function SaveSample() {
  const { copy, t } = useCopy();
  const [state, setState] = useState<"saving" | Date | null>(null);
  useEffect(() => {
    if (!state) return;
    const timer = window.setTimeout(() => setState(state === "saving" ? new Date() : null), state === "saving" ? 1800 : 2200);
    return () => window.clearTimeout(timer);
  }, [state]);
  return (
    <Sample name="Tide · Spinner · SaveStatus" note={copy.saveHint}>
      <Line>
        <span className="inline-flex items-center gap-2 rounded-pill border border-line px-3 py-1.5 text-caption text-secondary">
          <Tide width={18} />{t["vault.switching"]}
        </span>
        {[12, 16, 24].map(size => <Spinner key={size} size={size} />)}
        <Button size="sm" disabled={state === "saving"} className="min-w-28" onClick={() => setState("saving")}>
          {state === "saving" ? <><Spinner size={14} />{t["editor.saving"]}</>
            : state ? <><Check size={14} />{t["settings.saved"]}</> : t["common.save"]}
        </Button>
        <SaveStatus dirty={!state} progress={state} />
        <SaveStatus dirty progress="failed" />
      </Line>
    </Sample>
  );
}

export default function LoadingPreview() {
  const { copy } = useCopy();
  const reduced = useReducedMotion();
  const [still, setStill] = useState(false);
  return (
    <div id="loading" className="space-y-7" data-still={still || reduced}>
      <Button variant="ghost" size="xs" active={still || reduced} disabled={reduced}
        aria-pressed={still || reduced} onClick={() => setStill(value => !value)}>
        {(still || reduced) && <Check size={13} />}{copy.still}
      </Button>
      <TideStudio />
      <SaveSample />
      <SkeletonSample />
      <RefreshSample />
      <StartupChart />
    </div>
  );
}
