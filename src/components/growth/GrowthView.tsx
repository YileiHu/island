import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ExternalLink, Flag, Gauge, Pencil, Plus, Sprout } from "lucide-react";
import Button from "../Button";
import { SkeletonRows } from "../Skeleton";
import EmptyState from "../EmptyState";
import RetryNotice from "../RetryNotice";
import ConfirmDialog from "../ConfirmDialog";
import { useToolbar, useToolbarContribution } from "../toolbar/ToolbarProvider";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import type {
  DiaryEntrySummary,
  GrowthArtifact,
  GrowthCapability,
  GrowthChallenge,
  GrowthState,
  GrowthTask,
  GrowthTasksPayload,
} from "../../shared/models";
import { artifactDateForSeason, capabilityPalette, levelGrade } from "../../lib/growth";
import { useDiaryVault } from "../../lib/diaryVault";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { makeNoteDoc } from "../../lib/workspace/types";
import type { Translation } from "../../i18n/zh";
import GrowthSidebar from "./GrowthSidebar";
import GrowthBoard from "./GrowthBoard";
import GrowthChallengeDetail, { type ChallengeLeaveGuard } from "./GrowthChallengeDetail";
import GrowthChallengeModal from "./GrowthChallengeModal";
import GrowthResolveModal from "./GrowthResolveModal";
import GrowthChallengeBoard from "./GrowthChallengeBoard";
import GrowthTodayView from "./GrowthTodayView";
import GrowthDiaryArchive from "./GrowthDiaryArchive";
import GrowthTaskModal from "./GrowthTaskModal";
import GrowthChronicleView from "./GrowthChronicleView";
import GrowthCapabilityDetail from "./GrowthCapabilityDetail";
import GrowthCapabilityModal from "./GrowthCapabilityModal";
import GrowthReviewModal from "./GrowthReviewModal";
import GrowthEvidenceModal from "./GrowthEvidenceModal";
import GrowthDomainModal from "./GrowthDomainModal";
import GrowthArtifactModal from "./GrowthArtifactModal";
import GrowthArtifactDetail from "./GrowthArtifactDetail";
import { GROWTH_VIEW_META } from "./viewMeta";
import type {
  GrowthArtifactDefaults,
  GrowthTaskDefaults,
  GrowthViewKey,
} from "./types";

// The default domains are seeds, not fixed schema: names live in i18n and are
// user-editable data afterwards. A fresh vault gets all eight; vaults created
// with the original six are topped up with the two added later (情绪/生活).
const DEFAULT_DOMAINS: { key: keyof Translation; weight: number }[] = [
  { key: "growth.domain.cognition", weight: 0.15 },
  { key: "growth.domain.emotion", weight: 0.1 },
  { key: "growth.domain.expression", weight: 0.1 },
  { key: "growth.domain.interpersonal", weight: 0.1 },
  { key: "growth.domain.execution", weight: 0.15 },
  { key: "growth.domain.physical", weight: 0.1 },
  { key: "growth.domain.life", weight: 0.1 },
  { key: "growth.domain.professional", weight: 0.2 },
];

/** Domains introduced after the original six; existing vaults get them once. */
const UPGRADE_DOMAIN_KEYS: (keyof Translation)[] = [
  "growth.domain.emotion",
  "growth.domain.life",
];
const DOMAIN_UPGRADE_STORAGE_KEY = "ui_growth_domains_v2";

interface Props {
  active: boolean;
  /** Sidebar stays visible while a diary tab owns the workspace. */
  sidebarActive?: boolean;
}

type Detail = { kind: "capability" | "challenge" | "artifact"; id: number };

export default function GrowthView({ active, sidebarActive = active }: Props) {
  const { t } = useT();
  const showToast = useToast();
  const diary = useDiaryVault();
  const workspace = useWorkspace();
  const [data, setData] = useState<GrowthState | null>(null);
  const [tasks, setTasks] = useState<GrowthTasksPayload>({ open: [], completed: [] });
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [view, setView] = useState<GrowthViewKey>("today");
  // Set when the chronicle jumps into a specific season; cleared on sidebar nav.
  const [challengeFocus, setChallengeFocus] = useState<number | null>(null);
  const [filterDomainId, setFilterDomainId] = useState<number | null>(null);
  const [history, setHistory] = useState<Detail[]>([]);
  const detail = history[history.length - 1];
  const guard = useRef<ChallengeLeaveGuard>(null);
  const positions = useRef(new WeakMap<Detail, number>());
  const restoreDetail = useCallback((node: HTMLDivElement | null) => {
    if (!node || !detail) return;
    node.scrollTop = positions.current.get(detail) ?? 0;
  }, [detail]);
  const navigate = useCallback((go: () => void) => {
    if (guard.current) guard.current(go);
    else go();
  }, []);
  const openDetail = useCallback((kind: Detail["kind"], id: number) => {
    navigate(() => setHistory((stack) => {
      const index = stack.findIndex((entry) => entry.kind === kind && entry.id === id);
      return index < 0 ? [...stack, { kind, id }] : stack.slice(0, index + 1);
    }));
  }, [navigate]);
  const back = useCallback(() => navigate(() => setHistory((stack) => stack.slice(0, -1))), [navigate]);
  const [challengeEdit, setChallengeEdit] = useState<{
    challenge: GrowthChallenge | null; seasonId: number | null;
  } | null>(null);
  const editChallenge = useCallback((challenge: GrowthChallenge | null, seasonId: number | null) => {
    setChallengeEdit({ challenge, seasonId });
  }, []);
  const [resolveTarget, setResolveTarget] = useState<GrowthChallenge | null>(null);
  const [capabilityModal, setCapabilityModal] = useState<{ open: boolean; capability: GrowthCapability | null }>({
    open: false,
    capability: null,
  });
  const [reviewTarget, setReviewTarget] = useState<GrowthCapability | null>(null);
  const [evidenceTarget, setEvidenceTarget] = useState<GrowthCapability | null>(null);
  const [deletingCapability, setDeletingCapability] = useState<GrowthCapability | null>(null);
  const [domainModalOpen, setDomainModalOpen] = useState(false);
  const [taskModal, setTaskModal] = useState<{
    open: boolean;
    task: GrowthTask | null;
    capabilityId: number | null;
    challengeId: number | null;
  }>({ open: false, task: null, capabilityId: null, challengeId: null });
  const [deletingTask, setDeletingTask] = useState<GrowthTask | null>(null);
  const [deletingArtifact, setDeletingArtifact] = useState<GrowthArtifact | null>(null);
  const [artifactEdit, setArtifactEdit] = useState<{
    open: boolean;
    artifact: GrowthArtifact | null;
    defaults: GrowthArtifactDefaults;
  }>({ open: false, artifact: null, defaults: {} });
  const seededRef = useRef(false);

  const bump = useCallback(() => setVersion((value) => value + 1), []);

  // Tasks are created from several surfaces; the module root owns the dialog
  // so every entry point prefills the same links.
  const openNewTask = useCallback((defaults: GrowthTaskDefaults = {}) => {
    setTaskModal({
      open: true,
      task: null,
      capabilityId: defaults.capabilityId ?? null,
      challengeId: defaults.challengeId ?? null,
    });
  }, []);
  const openTask = useCallback((task: GrowthTask) => {
    setTaskModal({ open: true, task, capabilityId: null, challengeId: null });
  }, []);
  const openChallenge = useCallback((challenge: GrowthChallenge) => {
    openDetail("challenge", challenge.id);
  }, [openDetail]);
  const openCapabilityById = useCallback((id: number) => openDetail("capability", id), [openDetail]);
  const openToday = useCallback(() => setView("today"), []);

  const diaryVaultPath = diary.vaultPath;
  const diaryLocked = diary.locked;
  const diaryReady = diary.diaryReady;
  // Only a readable or locked diary has a usable path for chronicle reads.
  const diaryPassPath = diaryReady || diaryLocked ? diaryVaultPath : "";

  const openDiaryEntry = useCallback((entry: DiaryEntrySummary) => {
    if (!diaryReady) return;
    workspace.openDoc(makeNoteDoc(diaryVaultPath, entry.path, entry.title, "diary"));
  }, [diaryReady, diaryVaultPath, workspace]);

  const openSeason = useCallback((seasonId: number | null) => {
    setChallengeFocus(seasonId);
    setView("challenges");
  }, []);

  // Only completion needs a toast because it offers undo.
  const handleTaskToggled = useCallback(
    (task: GrowthTask, action: "completed" | "reopened") => {
      if (action === "reopened") return;
      showToast(t["growth.tasks.completedToast"].replace("{title}", task.title), {
        type: "success",
        action: {
          label: t["common.undo"],
          onClick: () => {
            void window.desktop
              .reopenGrowthTask(task.id)
              .then(bump)
              .catch(() => showToast(t["common.saveFailed"], "error"));
          },
        },
      });
    },
    [bump, showToast, t],
  );

  // All work creation and edit paths share this form.
  const openNewArtifact = useCallback((defaults: GrowthArtifactDefaults = {}) => {
    setArtifactEdit({ open: true, artifact: null, defaults });
  }, []);
  const openArtifact = useCallback((artifact: GrowthArtifact) => {
    openDetail("artifact", artifact.id);
  }, [openDetail]);
  const editArtifact = useCallback((artifact: GrowthArtifact) => {
    setArtifactEdit({ open: true, artifact, defaults: {} });
  }, []);
  const closeArtifactEdit = useCallback(() => {
    setArtifactEdit({ open: false, artifact: null, defaults: {} });
  }, []);
  const handleArtifactSaved = useCallback((saved: GrowthArtifact) => {
    setData((prev) => prev && ({
      ...prev, artifacts: prev.artifacts.map((item) => item.id === saved.id ? saved : item),
    }));
    closeArtifactEdit();
    bump();
  }, [bump, closeArtifactEdit]);

  const confirmDeleteArtifact = useCallback(async () => {
    if (!deletingArtifact) return;
    const target = deletingArtifact;
    try {
      await window.desktop.deleteGrowthArtifact(target.id);
      setDeletingArtifact(null);
      bump();
    } catch {
      showToast(t["common.deleteFailed"], "error");
      throw new Error("delete failed");
    }
  }, [deletingArtifact, bump, showToast, t]);

  const confirmDeleteTask = useCallback(async () => {
    if (!deletingTask) return;
    const target = deletingTask;
    try {
      await window.desktop.deleteGrowthTask(target.id);
      setDeletingTask(null);
      setTaskModal((current) =>
        current.task?.id === target.id
          ? { open: false, task: null, capabilityId: null, challengeId: null }
          : current,
      );
      bump();
    } catch {
      showToast(t["common.deleteFailed"], "error");
      throw new Error("delete failed");
    }
  }, [deletingTask, bump, showToast, t]);

  useEffect(() => {
    let cancelled = false;
    window.desktop
      .getGrowthState()
      .then((next) => {
        if (cancelled) return;
        setData(next);
        setLoadFailed(false);
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [version]);

  useEffect(() => {
    let cancelled = false;
    window.desktop
      .getGrowthTasks()
      .then((next) => {
        if (!cancelled) setTasks(next);
      })
      .catch(() => {
        if (!cancelled) showToast(t["growth.tasks.loadFailed"], {
          type: "error",
          action: { label: t["vault.retry"], onClick: bump },
        });
      });
    return () => {
      cancelled = true;
    };
  }, [version, showToast, t, bump]);

  // Seed the eight domains with localized names when the module is opened.
  // Existing vaults are topped up with the domains added after the original
  // six; the localized-name check leaves renames alone. Idempotent - the ref
  // stops a retry loop inside a session, and the storage flag stops the
  // top-up from repeating on later launches.
  useEffect(() => {
    if (!active) return;
    if (!data || seededRef.current) return;
    seededRef.current = true;
    const empty = data.domains.length === 0;
    const upgraded = localStorage.getItem(DOMAIN_UPGRADE_STORAGE_KEY) === "done";
    if (!empty && upgraded) return;
    let cancelled = false;
    void (async () => {
      try {
        if (empty) {
          for (const domain of DEFAULT_DOMAINS) {
            await window.desktop.createGrowthDomain(t[domain.key], domain.weight);
          }
        } else {
          const names = new Set(data.domains.map((domain) => domain.name));
          for (const key of UPGRADE_DOMAIN_KEYS) {
            if (names.has(t[key])) continue;
            const domain = DEFAULT_DOMAINS.find((item) => item.key === key);
            await window.desktop.createGrowthDomain(t[key], domain?.weight ?? 0.1);
          }
        }
        localStorage.setItem(DOMAIN_UPGRADE_STORAGE_KEY, "done");
      } catch {
        // A partial seed is still usable; the flag is only written after the
        // whole pass succeeds, so the next launch retries the missing rows.
      }
      if (!cancelled) bump();
    })();
    return () => {
      cancelled = true;
    };
  }, [active, data, t, bump]);

  useEffect(() => {
    const handler = () => bump();
    window.addEventListener("growth-changed", handler);
    const unsubscribe = window.desktop.onMobileTasksChanged(handler);
    return () => {
      window.removeEventListener("growth-changed", handler);
      unsubscribe();
    };
  }, [bump]);

  // A diary-origin note tab's back button asks the module to show the diary
  // view before the workspace is hidden.
  useEffect(() => {
    const switchTo = (next: GrowthViewKey) => navigate(() => {
      setHistory([]);
      setView(next);
    });
    const openDiary = () => switchTo("diary");
    const openTodayView = () => switchTo("today");
    window.addEventListener("growth:open-diary", openDiary);
    window.addEventListener("growth:open-today", openTodayView);
    return () => {
      window.removeEventListener("growth:open-diary", openDiary);
      window.removeEventListener("growth:open-today", openTodayView);
    };
  }, [navigate]);

  useEffect(() => {
    if (active) bump();
  }, [active, bump]);

  const domains = data?.domains ?? [];
  const capabilities = data?.capabilities ?? [];
  const capabilityColors = useMemo(
    () => capabilityPalette(domains, capabilities),
    [domains, capabilities],
  );
  const challenges = data?.challenges ?? [];
  const artifacts = data?.artifacts ?? [];
  const selected = detail?.kind === "capability" ? capabilities.find((item) => item.id === detail.id) : undefined;
  const challenge = detail?.kind === "challenge" ? challenges.find((item) => item.id === detail.id) : undefined;
  const artifact = detail?.kind === "artifact" ? artifacts.find((item) => item.id === detail.id) : undefined;
  const updateChallenge = useCallback((updated: GrowthChallenge) => {
    setData((prev) => prev && ({
      ...prev, challenges: prev.challenges.map((item) => item.id === updated.id ? updated : item),
    }));
    bump();
  }, [bump]);
  // Drop removed entries, including a previous page deleted during a refresh.
  useEffect(() => {
    if (!data || !history.length) return;
    const valid = history.filter(({ kind, id }) =>
      (kind === "capability" ? data.capabilities : kind === "challenge" ? data.challenges : data.artifacts)
        .some((entry) => entry.id === id));
    if (valid.length !== history.length) setHistory(valid);
  }, [data, history]);
  const seasons = data?.seasons ?? [];
  const currentSeason = seasons.find((season) => season.closedAt === null) ?? null;
  // The capability page's 本赛季 lens: capabilities any challenge of the
  // running season points at. Null means no season is running, so the lens
  // stays disabled.
  const seasonCapabilityIds = useMemo(() => {
    if (!currentSeason) return null;
    const ids = new Set<number>();
    for (const challenge of challenges) {
      if (challenge.seasonId === currentSeason.id && challenge.capabilityId !== null) {
        ids.add(challenge.capabilityId);
      }
    }
    return ids;
  }, [challenges, currentSeason]);
  const annualNotes = data?.annualNotes ?? [];
  const chronicleEntries = data?.chronicleEntries ?? [];

  const openNew = useCallback(() => {
    setCapabilityModal({ open: true, capability: null });
  }, []);

  const openCapability = useCallback((capability: GrowthCapability) => {
    openCapabilityById(capability.id);
  }, [openCapabilityById]);

  // The challenges view owns its own actions (season picker / edit season /
  // add challenge / add work) and registers them under a side key; the module
  // toolbar merges them in.
  const challengeActions = useToolbar("growth:challenge-actions");
  // The capability board registers its filters and count the same way.
  const capabilityActions = useToolbar("growth:capability-actions");
  // The chronicle page owns the year filter plus the add-moment / edit-summary
  // actions for the selected year.
  const chronicleActions = useToolbar("growth:chronicle-actions");
  // The embedded diary contributes its save status, insert action and mode
  // switch. The Today view owns focus, lock and delete.
  const todayActions = useToolbar("growth:today-actions");
  const diaryActions = useToolbar("growth:diary-actions");
  const diaryEditorActions = useToolbar("growth:diary-editor");

  // Empty pages already carry their create CTA inside the guide; the toolbar
  // entries would only duplicate it, so they stay hidden until there is data.
  const capabilitiesEmpty = loaded && data !== null && capabilities.length === 0;
  const seasonsEmpty = loaded && data !== null && seasons.length === 0;

  const ViewIcon = GROWTH_VIEW_META[view].icon;
  const viewLabelKey = GROWTH_VIEW_META[view].labelKey;
  const previous = history[history.length - 2];
  const previousName = previous?.kind === "capability" ? capabilities.find((item) => item.id === previous.id)?.name
    : previous?.kind === "challenge" ? challenges.find((item) => item.id === previous.id)?.title
    : previous?.kind === "artifact" ? artifacts.find((item) => item.id === previous.id)?.title
    : undefined;
  const toolbar = useMemo(() => {
    if (detail) {
      const type = t[detail.kind === "capability" ? "growth.capabilityDetailTitle"
        : detail.kind === "challenge" ? "growth.challengeDetailTitle" : "growth.artifactDetailTitle"];
      const backLabel = t["growth.detailBack"].replace("{name}", previousName ?? t[viewLabelKey]);
      const name = selected?.name ?? challenge?.title ?? artifact?.title;
      return {
        hideSidebar: false,
        title: (
          <div className="flex min-w-0 items-center gap-2">
            <Button variant="ghost" size="icon-sm" onClick={back}
              title={backLabel} aria-label={backLabel}>
              <ArrowLeft size={16} />
            </Button>
            <span className="shrink-0 text-secondary">{type}</span>
            <span className="truncate text-caption text-tertiary" title={name}>{name}</span>
          </div>
        ),
        trailing: (
          <>
            {artifact?.url.trim() && (
              <Button variant="ghost" size="xs" onClick={() => void window.desktop.openUrl(artifact.url)}>
                <ExternalLink size={14} />{t["growth.artifactOpenLink"]}
              </Button>
            )}
            <Button variant="ghost" size="xs" onClick={() => {
              if (selected) setCapabilityModal({ open: true, capability: selected });
              if (challenge) editChallenge(challenge, challenge.seasonId);
              if (artifact) editArtifact(artifact);
            }}>
              <Pencil size={14} />{t["growth.edit"]}
            </Button>
            {selected && (
              <Button variant="primary" size="xs" onClick={() => setReviewTarget(selected)}>
                <Gauge size={14} />{t["growth.review"]}
              </Button>
            )}
            {challenge?.status === "open" && (
              <Button variant="primary" size="xs" onClick={() => setResolveTarget(challenge)}>
                <Flag size={14} />{t["growth.challengeResolve"]}
              </Button>
            )}
          </>
        ),
      };
    }
    const current = view === "diary" ? diaryActions
      : view === "challenges" ? (seasonsEmpty ? null : challengeActions)
      : view === "chronicle" ? chronicleActions
      : view === "capabilities" ? (capabilitiesEmpty ? null : capabilityActions)
      : diaryEditorActions;
    return {
      hideSidebar: view === "today" && todayActions?.hideSidebar,
      title: (
        <h1 className="flex min-w-0 items-center gap-2" title={t[viewLabelKey]}>
          <ViewIcon size={16} className="shrink-0 text-[var(--accent-text)]" />
          <span className="truncate">{t[viewLabelKey]}</span>
        </h1>
      ),
      subtitle: current?.subtitle,
      tabs: current?.tabs,
      controls: current?.controls,
      actions: view === "today" && todayActions?.actions ? (
        <>
          {current?.actions}
          {todayActions.actions}
        </>
      ) : current?.actions,
      trailing: view === "capabilities" && !capabilitiesEmpty ? (
        <>
          {current?.trailing}
          <Button variant="primary" size="xs" className="ml-2" onClick={openNew}>
            <Plus size={16} />
            {t["growth.newCapability"]}
          </Button>
        </>
      ) : current?.trailing,
    };
  }, [
    detail, previousName, selected, challenge, artifact, back, editChallenge, editArtifact,
    t, view, ViewIcon, viewLabelKey, openNew, challengeActions, capabilityActions,
    chronicleActions, todayActions, diaryActions, diaryEditorActions, capabilitiesEmpty, seasonsEmpty,
  ]);
  useToolbarContribution("module:growth", toolbar);

  const confirmDelete = useCallback(async () => {
    if (!deletingCapability) return;
    const target = deletingCapability;
    try {
      await window.desktop.deleteGrowthCapability(target.id);
      setDeletingCapability(null);
      bump();
    } catch {
      showToast(t["common.deleteFailed"], "error");
      throw new Error("delete failed");
    }
  }, [deletingCapability, bump, showToast, t]);

  return (
    <div className="relative flex h-full">
      <GrowthSidebar
        active={sidebarActive && !(active && toolbar.hideSidebar)}
        view={active ? view : "diary"}
        onView={(next) => navigate(() => {
          setHistory([]);
          setChallengeFocus(null);
          // The sidebar's 能力 entry always lands on the all-domain 总览;
          // domain chips/additional navigation narrow it afterwards.
          if (next === "capabilities") setFilterDomainId(null);
          if (!active) workspace.showModule("growth");
          setView(next);
        })}
        capabilityCount={capabilities.length}
        openChallengeCount={challenges.filter((item) => item.status === "open").length}
      />

      {/* Preserve filters, season and scroll offsets without exposing the list to focus. */}
      <div key={view} inert={!!detail}
        className={`growth-view flex min-h-0 min-w-0 flex-1 flex-col ${detail ? "invisible absolute inset-0" : ""}`}>
        {loadFailed && data && (
          <RetryNotice message={t["growth.refreshFailed"]} onRetry={() => { setLoadFailed(false); bump(); }} />
        )}
        {!loaded ? (
          <SkeletonRows count={7} className="p-2" />
        ) : !data ? (
          <EmptyState
            size="module"
            fill
            icon={<Sprout size={32} className="text-faint" />}
            title={t["nav.growth"]}
            description={t["growth.loadFailed"]}
            cta={{ label: t["vault.retry"], onClick: () => { setLoaded(false); bump(); } }}
          />
        ) : view === "today" ? (
          <GrowthTodayView
            active={active}
            tasks={tasks}
            capabilityColors={capabilityColors}
            seasons={seasons}
            onOpenTask={openTask}
            onDeleteTask={setDeletingTask}
            onTaskToggled={handleTaskToggled}
            onChanged={bump}
            onOpenSeason={openSeason}
          />
        ) : view === "challenges" ? (
          <GrowthChallengeBoard
            seasons={seasons}
            challenges={challenges}
            artifacts={artifacts}
            focusSeasonId={challengeFocus}
            onChanged={bump}
            onOpenChallenge={openChallenge}
            onEditChallenge={editChallenge}
            onResolve={setResolveTarget}
            onOpenArtifact={openArtifact}
            onEditArtifact={editArtifact}
            onNewArtifact={openNewArtifact}
            onDeleteArtifact={setDeletingArtifact}
          />
        ) : view === "diary" ? (
          <GrowthDiaryArchive
            active={active}
            tasks={tasks}
            onOpenToday={openToday}
            onOpenTask={openTask}
          />
        ) : view === "chronicle" ? (
          <GrowthChronicleView
            version={version}
            seasons={seasons}
            challenges={challenges}
            artifacts={artifacts}
            annualNotes={annualNotes}
            chronicleEntries={chronicleEntries}
            domains={domains}
            capabilities={capabilities}
            tasks={tasks}
            onOpenSeason={(seasonId) => {
              setChallengeFocus(seasonId);
              setView("challenges");
            }}
            onOpenArtifact={openArtifact}
            onDeleteArtifact={setDeletingArtifact}
            onChanged={bump}
            diaryReady={diaryReady}
            diaryLocked={diaryLocked}
            diaryVaultPath={diaryPassPath}
            onOpenToday={openToday}
            onOpenDiaryEntry={openDiaryEntry}
          />
        ) : (
          <GrowthBoard
            domains={domains}
            capabilities={capabilities}
            seasonCapabilityIds={seasonCapabilityIds}
            filterDomainId={filterDomainId}
            onFilterDomain={setFilterDomainId}
            onEditDomains={() => setDomainModalOpen(true)}
            onOpen={openCapability}
            onNew={openNew}
            onEditCapability={(capability) => setCapabilityModal({ open: true, capability })}
            onReviewCapability={setReviewTarget}
            onAddEvidence={setEvidenceTarget}
            onNewTask={(capability) => openNewTask({ capabilityId: capability.id })}
            onDeleteCapability={setDeletingCapability}
          />
        )}
      </div>

      {detail && (
        <div
          key={`${detail.kind}-${detail.id}`}
          ref={restoreDetail}
          onScroll={(event) => positions.current.set(detail, event.currentTarget.scrollTop)}
          className="growth-view min-h-0 min-w-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]"
        >
          {loadFailed && <RetryNotice message={t["growth.refreshFailed"]} onRetry={bump} />}
          <div className="mx-auto w-full max-w-[1440px] px-[clamp(16px,3%,48px)] py-6">
            {selected && (
              <GrowthCapabilityDetail
                capability={selected}
                domain={domains.find((item) => item.id === selected.domainId) ?? null}
                onAddEvidence={() => setEvidenceTarget(selected)}
                onChanged={bump}
                tasks={tasks}
                challenges={challenges}
                artifacts={artifacts}
                onOpenArtifact={openArtifact}
                onNewArtifact={() => openNewArtifact({ capabilityId: selected.id })}
                onOpenTask={openTask}
                onDeleteTask={setDeletingTask}
                onNewTask={openNewTask}
                onOpenChallenge={openChallenge}
                onTaskToggled={handleTaskToggled}
              />
            )}
            {challenge && (
              <GrowthChallengeDetail
                challenge={challenge}
                guard={guard}
                artifacts={artifacts}
                tasks={[...tasks.open, ...tasks.completed]}
                onOpenArtifact={openArtifact}
                onNewArtifact={() => openNewArtifact({
                  challengeId: challenge.id,
                  capabilityId: challenge.capabilityId,
                  createdOn: artifactDateForSeason(seasons.find((item) => item.id === challenge.seasonId) ?? null),
                })}
                onOpenTask={openTask}
                onDeleteTask={setDeletingTask}
                onNewTask={openNewTask}
                onTaskToggled={handleTaskToggled}
                onOpenCapability={openCapabilityById}
                onUpdated={updateChallenge}
                onChanged={bump}
              />
            )}
            {artifact && (
              <GrowthArtifactDetail artifact={artifact} challenges={challenges} seasons={seasons}
                onOpenChallenge={openChallenge} onOpenCapability={openCapabilityById} />
            )}
          </div>
        </div>
      )}

      <GrowthChallengeModal
        open={challengeEdit !== null}
        challenge={challengeEdit?.challenge ?? null}
        capabilities={capabilities}
        domains={domains}
        seasons={seasons}
        defaultSeasonId={challengeEdit?.seasonId ?? currentSeason?.id ?? null}
        onClose={() => setChallengeEdit(null)}
        onSaved={updateChallenge}
      />
      <GrowthResolveModal
        open={resolveTarget !== null}
        challenge={resolveTarget}
        onClose={() => setResolveTarget(null)}
        onResolved={(result) => {
          showToast(result.capability && result.snapshot
            ? t["growth.challengePassedToast"].replace("{name}", result.capability.name).replace("{level}", levelGrade(result.capability.level))
            : t["growth.challengeRecordedToast"]);
          updateChallenge(result.challenge);
          if (challenge?.id !== result.challenge.id) openChallenge(result.challenge);
        }}
      />

      <GrowthCapabilityModal
        open={capabilityModal.open}
        capability={capabilityModal.capability}
        domains={domains}
        defaultDomainId={filterDomainId}
        onClose={() => setCapabilityModal({ open: false, capability: null })}
        onSaved={bump}
      />

      <GrowthReviewModal
        open={reviewTarget !== null}
        capability={reviewTarget}
        challenges={challenges}
        onClose={() => setReviewTarget(null)}
        onReviewed={bump}
      />

      <GrowthEvidenceModal
        open={evidenceTarget !== null}
        capabilityId={evidenceTarget?.id ?? null}
        capabilityName={evidenceTarget?.name ?? null}
        onClose={() => setEvidenceTarget(null)}
        onSaved={bump}
      />

      <GrowthDomainModal
        open={domainModalOpen}
        domains={domains}
        onClose={() => setDomainModalOpen(false)}
        onSaved={bump}
      />

      <GrowthTaskModal
        open={taskModal.open}
        task={taskModal.task}
        defaultCapabilityId={taskModal.capabilityId}
        defaultChallengeId={taskModal.challengeId}
        challenges={challenges}
        currentSeasonId={currentSeason?.id ?? null}
        capabilities={capabilities}
        domains={domains}
        onClose={() =>
          setTaskModal({ open: false, task: null, capabilityId: null, challengeId: null })
        }
        onSaved={bump}
      />

      <GrowthArtifactModal
        open={artifactEdit.open}
        artifact={artifactEdit.artifact}
        defaults={artifactEdit.defaults}
        capabilities={capabilities}
        domains={domains}
        challenges={challenges}
        onClose={closeArtifactEdit}
        onSaved={handleArtifactSaved}
      />

      <ConfirmDialog
        open={deletingTask !== null}
        message={t["growth.deleteTaskConfirm"]}
        onConfirm={confirmDeleteTask}
        onClose={() => setDeletingTask(null)}
      />

      <ConfirmDialog
        open={deletingArtifact !== null}
        message={t["growth.deleteArtifactConfirm"]}
        onConfirm={confirmDeleteArtifact}
        onClose={() => setDeletingArtifact(null)}
      />

      <ConfirmDialog
        open={deletingCapability !== null}
        message={t["growth.deleteCapabilityConfirm"]}
        confirmLabel={t["growth.delete"]}
        onConfirm={confirmDelete}
        onClose={() => setDeletingCapability(null)}
      />
    </div>
  );
}
