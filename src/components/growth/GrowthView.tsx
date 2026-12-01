import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, CalendarDays, NotebookPen, Plus, Puzzle, Route, Sprout } from "lucide-react";
import Button from "../Button";
import { SkeletonRows } from "../Skeleton";
import EmptyState from "../EmptyState";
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
import { capabilityPalette } from "../../lib/growth";
import { useDiaryVault } from "../../lib/diaryVault";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { makeNoteDoc } from "../../lib/workspace/types";
import type { Translation } from "../../i18n/zh";
import GrowthSidebar from "./GrowthSidebar";
import GrowthBoard from "./GrowthBoard";
import GrowthChallengeBoard from "./GrowthChallengeBoard";
import GrowthTodayView from "./GrowthTodayView";
import GrowthDiaryArchive from "./GrowthDiaryArchive";
import GrowthDiaryRelatedModal from "./GrowthDiaryRelatedModal";
import GrowthTaskModal from "./GrowthTaskModal";
import GrowthChronicleView from "./GrowthChronicleView";
import GrowthCapabilityCard from "./GrowthCapabilityCard";
import GrowthCapabilityModal from "./GrowthCapabilityModal";
import GrowthReviewModal from "./GrowthReviewModal";
import GrowthEvidenceModal from "./GrowthEvidenceModal";
import GrowthDomainModal from "./GrowthDomainModal";
import GrowthArtifactModal from "./GrowthArtifactModal";
import GrowthArtifactDetail from "./GrowthArtifactDetail";
import type {
  GrowthArtifactDefaults,
  GrowthDiaryFilter,
  GrowthTaskDefaults,
  GrowthViewKey,
} from "./types";

/** Toolbar follows the project convention: it names the current view. */
const VIEW_META: Record<GrowthViewKey, { icon: typeof Sprout; labelKey: keyof Translation }> = {
  today: { icon: CalendarDays, labelKey: "growth.view.today" },
  diary: { icon: NotebookPen, labelKey: "growth.view.diary" },
  capabilities: { icon: Puzzle, labelKey: "growth.view.capabilities" },
  challenges: { icon: Route, labelKey: "growth.view.challenges" },
  chronicle: { icon: BookOpen, labelKey: "growth.view.chronicle" },
};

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
const DOMAIN_UPGRADE_STORAGE_KEY = "prism_growth_domains_v2";

interface Props {
  active: boolean;
  /** Sidebar stays visible while a diary tab owns the workspace. */
  sidebarActive?: boolean;
}

export default function GrowthView({ active, sidebarActive = active }: Props) {
  const { t } = useT();
  const showToast = useToast();
  const diary = useDiaryVault();
  const workspace = useWorkspace();
  const [data, setData] = useState<GrowthState | null>(null);
  const [tasks, setTasks] = useState<GrowthTasksPayload>({ open: [], completed: [] });
  const [loaded, setLoaded] = useState(false);
  const [version, setVersion] = useState(0);
  const [view, setView] = useState<GrowthViewKey>("today");
  // Set when the chronicle jumps into a specific season; cleared on sidebar nav.
  const [challengeFocus, setChallengeFocus] = useState<number | null>(null);
  const [filterDomainId, setFilterDomainId] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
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
  // Set when another surface asks the season board to open one challenge.
  const [challengeToOpen, setChallengeToOpen] = useState<number | null>(null);
  const [deletingTask, setDeletingTask] = useState<GrowthTask | null>(null);
  const [artifactDetail, setArtifactDetail] = useState<GrowthArtifact | null>(null);
  const [deletingArtifact, setDeletingArtifact] = useState<GrowthArtifact | null>(null);
  const [artifactEdit, setArtifactEdit] = useState<{
    open: boolean;
    artifact: GrowthArtifact | null;
    defaults: GrowthArtifactDefaults;
  }>({ open: false, artifact: null, defaults: {} });
  const [relatedDiaryFilter, setRelatedDiaryFilter] = useState<GrowthDiaryFilter | null>(null);
  const [relatedDiaryEntries, setRelatedDiaryEntries] = useState<DiaryEntrySummary[]>([]);
  const [relatedDiaryLoading, setRelatedDiaryLoading] = useState(false);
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
    setChallengeFocus(challenge.seasonId);
    setChallengeToOpen(challenge.id);
    setView("challenges");
  }, []);
  const openCapabilityById = useCallback((capabilityId: number) => {
    setSelectedId(capabilityId);
    setView("capabilities");
  }, []);
  const openToday = useCallback(() => setView("today"), []);

  const diaryVaultPath = diary.vaultPath;
  const diaryLocked = diary.locked;
  const diaryReady = diary.diaryReady;
  // Only a readable or locked diary has a usable path for chronicle reads.
  const diaryPassPath = diaryReady || diaryLocked ? diaryVaultPath : "";
  // Async related-diary reads must not land after the vault locks; the lock
  // effect below clears the visible list, and this ref stops a late reply.
  const diaryReadyRef = useRef(diaryReady);
  diaryReadyRef.current = diaryReady;

  const openRelatedDiary = useCallback(async (filter: GrowthDiaryFilter) => {
    if (!diaryReady) return;
    setRelatedDiaryFilter(filter);
    setRelatedDiaryEntries([]);
    setRelatedDiaryLoading(true);
    try {
      const entries = await window.prism.getRelatedDiary({
        vaultPath: diaryVaultPath,
        from: filter.from,
        to: filter.to,
      });
      if (diaryReadyRef.current) setRelatedDiaryEntries(entries);
    } catch {
      if (diaryReadyRef.current) setRelatedDiaryEntries([]);
    } finally {
      setRelatedDiaryLoading(false);
    }
  }, [diaryReady, diaryVaultPath]);

  const openDiaryEntry = useCallback((entry: DiaryEntrySummary) => {
    if (!diaryReady) return;
    setRelatedDiaryFilter(null);
    setSelectedId(null);
    setArtifactDetail(null);
    window.dispatchEvent(new Event("prism:growth-close-details"));
    workspace.openDoc(makeNoteDoc(diaryVaultPath, entry.path, entry.title, "diary"));
  }, [diaryReady, diaryVaultPath, workspace]);

  const openSeason = useCallback((seasonId: number | null) => {
    setChallengeFocus(seasonId);
    setView("challenges");
  }, []);

  useEffect(() => {
    if (diaryReady) return;
    setRelatedDiaryFilter(null);
    setRelatedDiaryEntries([]);
  }, [diaryReady]);

  // The completion toast offers undo; reopened tasks just report the change.
  const handleTaskToggled = useCallback(
    (task: GrowthTask, action: "completed" | "reopened") => {
      if (action === "reopened") {
        showToast(t["growth.tasks.reopenedToast"].replace("{title}", task.title), "success");
        return;
      }
      showToast(t["growth.tasks.completedToast"].replace("{title}", task.title), {
        type: "success",
        action: {
          label: t["common.undo"],
          onClick: () => {
            void window.prism
              .reopenGrowthTask(task.id)
              .then(bump)
              .catch(() => showToast(t["common.saveFailed"], "error"));
          },
        },
      });
    },
    [bump, showToast, t],
  );

  // Works are shown on the season wall and the chronicle, but edited from one
  // shared dialog owned here so every entry point gets the same form.
  const openNewArtifact = useCallback((defaults: GrowthArtifactDefaults = {}) => {
    setArtifactEdit({ open: true, artifact: null, defaults });
  }, []);
  const openArtifact = useCallback((artifact: GrowthArtifact) => {
    setArtifactDetail(artifact);
  }, []);
  const editArtifact = useCallback((artifact: GrowthArtifact) => {
    setArtifactEdit({ open: true, artifact, defaults: {} });
  }, []);
  const closeArtifactEdit = useCallback(() => {
    setArtifactEdit({ open: false, artifact: null, defaults: {} });
  }, []);
  const handleArtifactSaved = useCallback((saved: GrowthArtifact) => {
    // The detail may be open underneath the edit dialog: keep it in sync.
    setArtifactDetail((current) => (current && current.id === saved.id ? saved : current));
    closeArtifactEdit();
    bump();
  }, [bump, closeArtifactEdit]);

  const confirmDeleteArtifact = useCallback(async () => {
    if (!deletingArtifact) return;
    const target = deletingArtifact;
    try {
      await window.prism.deleteGrowthArtifact(target.id);
      setDeletingArtifact(null);
      setArtifactDetail((current) => (current?.id === target.id ? null : current));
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
      await window.prism.deleteGrowthTask(target.id);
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
    window.prism
      .getGrowthState()
      .then((next) => {
        if (!cancelled) setData(next);
      })
      .catch(() => {
        if (!cancelled) showToast(t["common.actionFailed"], "error");
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [version, showToast, t]);

  useEffect(() => {
    let cancelled = false;
    window.prism
      .getGrowthTasks()
      .then((next) => {
        if (!cancelled) setTasks(next);
      })
      .catch(() => {
        /* keep the previous snapshot */
      });
    return () => {
      cancelled = true;
    };
  }, [version]);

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
            await window.prism.createGrowthDomain(t[domain.key], domain.weight);
          }
        } else {
          const names = new Set(data.domains.map((domain) => domain.name));
          for (const key of UPGRADE_DOMAIN_KEYS) {
            if (names.has(t[key])) continue;
            const domain = DEFAULT_DOMAINS.find((item) => item.key === key);
            await window.prism.createGrowthDomain(t[key], domain?.weight ?? 0.1);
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
    return () => window.removeEventListener("growth-changed", handler);
  }, [bump]);

  // A diary-origin note tab's back button asks the module to show the diary
  // view before the workspace is hidden.
  useEffect(() => {
    const openDiary = () => setView("diary");
    window.addEventListener("prism:open-growth-diary", openDiary);
    return () => window.removeEventListener("prism:open-growth-diary", openDiary);
  }, []);

  useEffect(() => {
    if (active) bump();
  }, [active, bump]);

  const selected = useMemo(
    () => data?.capabilities.find((capability) => capability.id === selectedId) ?? null,
    [data, selectedId],
  );
  const selectedDomain = useMemo(() => {
    if (!data || !selected) return null;
    return data.domains.find((domain) => domain.id === selected.domainId) ?? null;
  }, [data, selected]);
  const domains = data?.domains ?? [];
  const capabilities = data?.capabilities ?? [];
  const capabilityColors = useMemo(
    () => capabilityPalette(domains, capabilities),
    [domains, capabilities],
  );
  const challenges = data?.challenges ?? [];
  const artifacts = data?.artifacts ?? [];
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
    setSelectedId(capability.id);
  }, []);

  // The challenges view owns its own actions (new / edit / settle season) and
  // registers them under a side key; the module toolbar merges them in.
  const challengeActions = useToolbar("growth:challenge-actions");
  // The capability board registers its filters and count the same way.
  const capabilityActions = useToolbar("growth:capability-actions");
  // The chronicle page owns the year filter plus the add-moment / edit-summary
  // actions for the selected year.
  const chronicleActions = useToolbar("growth:chronicle-actions");
  // Today's page owns the date subtitle and the diary-vault lock action; the
  // embedded editor contributes its mode toggle and insert action. The archive
  // page owns its own subtitle, year filter and lock action.
  const todayActions = useToolbar("growth:today-actions");
  const diaryActions = useToolbar("growth:diary-actions");
  const diaryEditorActions = useToolbar("growth:diary-editor");

  // Empty pages already carry their create CTA inside the guide; the toolbar
  // entries would only duplicate it, so they stay hidden until there is data.
  const capabilitiesEmpty = loaded && data !== null && capabilities.length === 0;
  const seasonsEmpty = loaded && data !== null && seasons.length === 0;

  const ViewIcon = VIEW_META[view].icon;
  const viewLabelKey = VIEW_META[view].labelKey;
  const toolbar = useMemo(
    () => ({
      title: (
        <span className="flex items-center gap-2 text-body font-medium text-primary">
          <ViewIcon size={14} className="text-[var(--accent-text)]" />
          {t[viewLabelKey]}
        </span>
      ),
      subtitle:
        view === "today"
          ? todayActions?.subtitle
          : view === "diary"
            ? diaryActions?.subtitle
            : view === "capabilities" && !capabilitiesEmpty
              ? capabilityActions?.subtitle
              : undefined,
      controls: view === "today" ? diaryEditorActions?.controls : undefined,
      actions:
        view === "today" ? (
          diaryEditorActions?.actions || todayActions?.actions ? (
            <>
              {diaryEditorActions?.actions}
              {todayActions?.actions}
            </>
          ) : undefined
        ) : view === "challenges" ? (
          seasonsEmpty ? undefined : challengeActions?.actions
        ) : view === "capabilities" ? (
          capabilitiesEmpty ? undefined : (
            <>
              {capabilityActions?.actions}
              <Button
                variant="ghost"
                size="icon-sm"
                title={t["growth.newCapability"]}
                aria-label={t["growth.newCapability"]}
                onClick={openNew}
              >
                <Plus size={15} />
              </Button>
            </>
          )
        ) : view === "diary" ? (
          diaryActions?.actions
        ) : view === "chronicle" ? (
          chronicleActions?.actions
        ) : undefined,
    }),
    [
      t,
      view,
      viewLabelKey,
      openNew,
      challengeActions,
      capabilityActions,
      chronicleActions,
      todayActions,
      diaryActions,
      diaryEditorActions,
      capabilitiesEmpty,
      seasonsEmpty,
    ],
  );
  useToolbarContribution("module:growth", toolbar);

  const confirmDelete = useCallback(async () => {
    if (!deletingCapability) return;
    const target = deletingCapability;
    try {
      await window.prism.deleteGrowthCapability(target.id);
      setSelectedId((current) => (current === target.id ? null : current));
      setDeletingCapability(null);
      bump();
    } catch {
      showToast(t["common.deleteFailed"], "error");
      throw new Error("delete failed");
    }
  }, [deletingCapability, bump, showToast, t]);

  return (
    <div className="flex h-full">
      <GrowthSidebar
        active={sidebarActive}
        view={view}
        onView={(next) => {
          setChallengeFocus(null);
          // The sidebar's 能力 entry always lands on the all-domain 总览;
          // domain chips/additional navigation narrow it afterwards.
          if (next === "capabilities") setFilterDomainId(null);
          if (!active) workspace.showModule("growth");
          setView(next);
        }}
        capabilityCount={capabilities.length}
        openChallengeCount={challenges.filter((item) => item.status === "open").length}
      />

      <div key={view} className="growth-view flex min-h-0 min-w-0 flex-1 flex-col">
        {!loaded ? (
          <SkeletonRows count={7} className="p-2" />
        ) : !data ? (
          <EmptyState
            size="module"
            fill
            icon={<Sprout size={32} className="text-faint" />}
            title={t["nav.growth"]}
            description={t["growth.loadFailed"]}
          />
        ) : view === "today" ? (
          <GrowthTodayView
            active={active}
            tasks={tasks}
            capabilityColors={capabilityColors}
            challenges={challenges}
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
            capabilities={capabilities}
            domains={domains}
            tasks={tasks}
            focusSeasonId={challengeFocus}
            openChallengeId={challengeToOpen}
            onChallengeOpened={() => setChallengeToOpen(null)}
            onChanged={bump}
            onOpenTask={openTask}
            onNewTask={openNewTask}
            onDeleteTask={setDeletingTask}
            onTaskToggled={handleTaskToggled}
            onOpenCapability={openCapabilityById}
            onOpenArtifact={openArtifact}
            onEditArtifact={editArtifact}
            onNewArtifact={openNewArtifact}
            onDeleteArtifact={setDeletingArtifact}
            diaryReady={diaryReady}
            onOpenRelatedDiary={openRelatedDiary}
          />
        ) : view === "diary" ? (
          <GrowthDiaryArchive
            active={active}
            tasks={tasks}
            onOpenToday={openToday}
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

      <GrowthCapabilityCard
        open={selected !== null}
        capability={selected}
        domain={selectedDomain}
        onClose={() => setSelectedId(null)}
        onEdit={() => setCapabilityModal({ open: true, capability: selected })}
        onReview={() => setReviewTarget(selected)}
        onAddEvidence={() => setEvidenceTarget(selected)}
        onChanged={bump}
        tasks={tasks}
        challenges={challenges}
        onOpenTask={openTask}
        onDeleteTask={setDeletingTask}
        onNewTask={openNewTask}
        onOpenChallenge={openChallenge}
        onTaskToggled={handleTaskToggled}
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

      <GrowthArtifactDetail
        open={artifactDetail !== null}
        artifact={artifactDetail}
        challenges={challenges}
        seasons={seasons}
        onClose={() => setArtifactDetail(null)}
        onEdit={editArtifact}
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

      <GrowthDiaryRelatedModal
        open={relatedDiaryFilter !== null}
        label={relatedDiaryFilter?.label ?? ""}
        entries={relatedDiaryEntries}
        loading={relatedDiaryLoading}
        onClose={() => setRelatedDiaryFilter(null)}
        onOpenEntry={openDiaryEntry}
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
