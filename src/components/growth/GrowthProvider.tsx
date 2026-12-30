import { SEASON_RANKS, seasonRankDisplayIndex, seasonRankTotal } from "../../shared/seasonRank";
import { currentGrowthSeason, defaultGrowthSeason } from "../../lib/growth";
import { startLoad } from "../../lib/loadTiming";
import { motionDurationMs } from "../../lib/motion";
import { createContext, useContext, useCallback, useEffect, useRef, useState } from "react";
import ConfirmDialog from "../ConfirmDialog";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import type {
  GrowthArtifact,
  GrowthCapability,
  GrowthChallenge,
  GrowthState,
  GrowthTask,
  GrowthTasksPayload,
} from "../../shared/models";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { resolveGrowthTab } from "../../lib/workspace/tabRegistry";
import type { LeaveGuard } from "./GrowthTextSection";
import { makeGrowthTab, growthTabId, type GrowthViewKey } from "../../lib/workspace/types";
import type { Translation } from "../../i18n/zh";
import GrowthChallengeModal from "./GrowthChallengeModal";
import GrowthResolveModal from "./GrowthResolveModal";
import GrowthTaskModal from "./GrowthTaskModal";
import GrowthCapabilityModal from "./GrowthCapabilityModal";
import GrowthReviewModal from "./GrowthReviewModal";
import GrowthEvidenceModal from "./GrowthEvidenceModal";
import GrowthDomainModal from "./GrowthDomainModal";
import GrowthArtifactModal from "./GrowthArtifactModal";
import type {
  GrowthArtifactDefaults,
  GrowthTaskDefaults,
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

// One snapshot and one dialog host for the module and every workspace pane.
export function useGrowthController(active: boolean) {
  const { t } = useT();
  const showToast = useToast();
  const workspace = useWorkspace();
  const [data, setData] = useState<GrowthState | null>(null);
  const [tasks, setTasks] = useState<GrowthTasksPayload>({ open: [], completed: [] });
  const [taskStatus, setTaskStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [quickCapture, setQuickCapture] = useState(false);
  // Consuming a one-shot destination must not update both the object and
  // growth providers again during the journal's first frame.
  const pendingJournal = useRef<{ date: string | null; index: boolean; finish: () => void } | null>(null);
  const [journalRevision, setJournalRevision] = useState(0);
  const takeJournalRequest = useCallback(() => {
    const request = pendingJournal.current;
    pendingJournal.current = null;
    request?.finish();
    return request;
  }, []);
  const [version, setVersion] = useState(0);
  const { state: { growthView: view }, setGrowthView: setView } = workspace;
  const { seasonUid, filters } = workspace.state;
  const challengeFocus = data?.seasons.find(item => item.uid === seasonUid)?.id ?? null;
  const setChallengeFocus = useCallback((id: number | null) => {
    const seasons = data?.seasons ?? [];
    const target = seasons.find(item => item.id === id) ?? defaultGrowthSeason(seasons);
    setView("challenges", target?.uid ?? null);
  }, [data, setView]);
  const filterDomainId = data?.domains.some(item => item.id === filters.domainId) ? filters.domainId : null;
  const setFilterDomainId = useCallback((domainId: number | null) => workspace.updateFilters({ domainId }), [workspace.updateFilters]);
  const [challengeEdit, setChallengeEdit] = useState<{
    open: boolean;
    template?: GrowthChallenge;
    challenge: GrowthChallenge | null;
    capabilityId: number | null;
  }>({ open: false, challenge: null, capabilityId: null });
  const editChallenge = useCallback((
    challenge: GrowthChallenge | null,
    capabilityId: number | null = null,
    template?: GrowthChallenge,
  ) => {
    setChallengeEdit({ open: true, challenge, capabilityId, template });
  }, []);
  const [resolveTarget, showResolve] = useState<GrowthChallenge | null>(null);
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
    date?: string;
    title?: string;
    onCreated?: () => void;
  }>({ open: false, task: null, capabilityId: null, challengeId: null });
  const [deletingTask, setDeletingTask] = useState<GrowthTask | null>(null);
  const [deletingArtifact, setDeletingArtifact] = useState<GrowthArtifact | null>(null);
  const [artifactEdit, setArtifactEdit] = useState<{
    open: boolean;
    artifact: GrowthArtifact | null;
    defaults: GrowthArtifactDefaults;
  }>({ open: false, artifact: null, defaults: {} });
  const challengeGuards = useRef(new Map<string, LeaveGuard>());
  const setResolveTarget = useCallback((challenge: GrowthChallenge) => {
    const guard = challengeGuards.current.get(challenge.uid);
    if (guard) guard(() => showResolve(challenge));
    else showResolve(challenge);
  }, []);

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
      date: defaults.date,
      title: defaults.title,
      onCreated: defaults.onCreated,
    });
  }, []);
  const openTask = useCallback((task: GrowthTask) => {
    setTaskModal({ open: true, task, capabilityId: null, challengeId: null });
  }, []);
  const { state, updateDoc, invalidateDocs, prepareClose, showModule } = workspace;
  const visit = useCallback((next: GrowthViewKey, seasonId: number | null = null) => {
    showModule("growth", () => {
      if (next === "challenges") setChallengeFocus(seasonId);
      else if (next !== view) setView(next);
    });
  }, [showModule, view, setView, setChallengeFocus]);
  const visitJournal = useCallback((date: string | null = null, index = false) => {
    showModule("growth", () => {
      if (view !== "today") setView("today");
      pendingJournal.current = { date, index, finish: startLoad("journal.navigation") };
      setJournalRevision(revision => revision + 1);
    });
  }, [showModule, view, setView]);
  useEffect(() => {
    if (view !== "today") pendingJournal.current = null;
  }, [view]);
  // Only completion needs a toast because it offers undo.
  const handleTaskToggled = useCallback(
    (task: GrowthTask, action: "completed" | "reopened") => {
      // Hand off the pen stroke to the saved row in the same render. A
      // concurrent refresh may already have moved, edited or removed it.
      setTasks(current => {
        const from = action === "completed" ? "open" : "completed";
        const to = action === "completed" ? "completed" : "open";
        const row = current[from].find(item => item.id === task.id && item.uid === task.uid);
        if (!row) return current;
        return {
          ...current,
          [from]: current[from].filter(item => item !== row),
          [to]: [{ ...row, completedAt: task.completedAt }, ...current[to]],
        };
      });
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
  const editArtifact = useCallback((artifact: GrowthArtifact) => {
    setArtifactEdit({ open: true, artifact, defaults: {} });
  }, []);
  const closeArtifactEdit = useCallback(() => {
    setArtifactEdit({ open: false, artifact: null, defaults: {} });
  }, []);
  const updateArtifact = useCallback((saved: GrowthArtifact) => {
    setData((prev) => prev && ({
      ...prev, artifacts: prev.artifacts.some(item => item.uid === saved.uid)
        ? prev.artifacts.map(item => item.uid === saved.uid ? saved : item)
        : [...prev.artifacts, saved],
    }));
    bump();
  }, [bump]);
  const handleArtifactSaved = (saved: GrowthArtifact) => {
    updateArtifact(saved);
    if (!artifactEdit.artifact) workspace.openDoc(makeGrowthTab("artifact", saved.title, saved.uid));
  };

  const confirmDeleteArtifact = useCallback(async () => {
    if (!deletingArtifact) return;
    const target = deletingArtifact;
    try {
      const id = growthTabId("artifact", target.uid);
      if (workspace.openDocumentIds.has(id) && !await prepareClose([id])) return;
      await window.desktop.deleteGrowthArtifact(target.id);
      invalidateDocs([id]);
      setDeletingArtifact(null);
      bump();
    } catch {
      showToast(t["common.deleteFailed"], "error");
      throw new Error("delete failed");
    }
  }, [deletingArtifact, bump, showToast, t, invalidateDocs, prepareClose, workspace.openDocumentIds]);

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
        if (cancelled) return;
        setTasks(next);
        setTaskStatus("ready");
      })
      .catch(() => {
        if (cancelled) return;
        setTaskStatus(current => current === "ready" ? current : "failed");
        showToast(t["growth.tasks.loadFailed"], {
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
    const unsubscribe = window.desktop.onMobileTasksChanged(handler);
    const calendar = window.desktop.onGrowthCalendarChanged(handler);
    const unlocked = window.desktop.onVaultUnlocked(handler);
    return () => {
      unsubscribe();
      calendar();
      unlocked();
    };
  }, [bump]);

  // Version zero already loads both datasets. On return, paint the current
  // snapshot first. An explicit refresh supersedes this background check.
  const wasActive = useRef(active);
  useEffect(() => {
    const returning = active && !wasActive.current;
    wasActive.current = active;
    if (!returning || !loaded) return;
    const timer = window.setTimeout(bump, motionDurationMs("slow"));
    return () => window.clearTimeout(timer);
  }, [active, loaded, version, bump]);

  useEffect(() => {
    if (!active || view !== "today" || loadFailed || taskStatus === "failed") setQuickCapture(false);
  }, [active, view, loadFailed, taskStatus, quickCapture]);

  const domains = data?.domains ?? [];
  const capabilities = data?.capabilities ?? [];
  const challenges = data?.challenges ?? [];
  const artifacts = data?.artifacts ?? [];
  const updateChallenge = useCallback((updated: GrowthChallenge) => {
    setData((prev) => prev && ({
      ...prev, challenges: prev.challenges.some(item => item.uid === updated.uid)
        ? prev.challenges.map(item => item.uid === updated.uid ? updated : item)
        : [...prev.challenges, updated],
    }));
    bump();
  }, [bump]);
  const handleChallengeSaved = (saved: GrowthChallenge) => {
    updateChallenge(saved);
    if (!challengeEdit.challenge) workspace.openDoc(makeGrowthTab("challenge", saved.title, saved.uid));
  };
  const seasons = data?.seasons ?? [];
  const currentSeason = currentGrowthSeason(seasons);
  useEffect(() => {
    if (!active || view !== "challenges" || !loaded || loadFailed) return;
    if ((!seasons.length && seasonUid === null) || seasons.some(item => item.id === challengeFocus)) return;
    setView("challenges", defaultGrowthSeason(seasons)?.uid ?? null, true);
  }, [active, view, loaded, loadFailed, seasons, challengeFocus, seasonUid, setView]);
  useEffect(() => {
    if (!active || !currentSeason) return;
    const key = "growth.lastSeason";
    const lastStart = localStorage.getItem(key);
    const previous = seasons.find((item) => item.startDate === lastStart);
    if (previous && previous.startDate < currentSeason.startDate) {
      const details = [t["growth.seasonRecap"].replace("{title}", previous.title)];
      if (previous.rank && previous.closedAt) {
        const points = seasonRankTotal(previous.rank);
        const index = seasonRankDisplayIndex(previous.rank, points);
        details.push(t[`growth.rank.${SEASON_RANKS[index].key}`], t["growth.rank.points"].replace("{points}", String(points)));
      }
      showToast(details.join(" · "), {
        type: "success",
        action: { label: t["growth.viewRecap"], onClick: () => visit("challenges", previous.id) },
      });
    }
    if (lastStart !== currentSeason.startDate) localStorage.setItem(key, currentSeason.startDate);
  }, [currentSeason, seasons, active, showToast, t, visit]);

  const confirmDelete = useCallback(async () => {
    if (!deletingCapability) return;
    const target = deletingCapability;
    try {
      const linked = new Set([
        growthTabId("capability", target.uid),
        ...challenges.filter((item) => item.capabilityId === target.id).map((item) => growthTabId("challenge", item.uid)),
        ...artifacts.filter((item) => item.capabilityId === target.id).map((item) => growthTabId("artifact", item.uid)),
      ]);
      const affected = state.tabs.filter((tab) => linked.has(tab.id)).map((tab) => tab.id);
      if (affected.length && !await prepareClose(affected)) return;
      await window.desktop.deleteGrowthCapability(target.id);
      invalidateDocs([...linked]);
      setDeletingCapability(null);
      bump();
    } catch {
      showToast(t["common.deleteFailed"], "error");
      throw new Error("delete failed");
    }
  }, [deletingCapability, bump, showToast, t, challenges, artifacts, state.tabs, prepareClose, invalidateDocs]);

  const retry = useCallback(() => { setLoaded(false); bump(); }, [bump]);
  useEffect(() => {
    if (!data || loadFailed) return;
    const removed: string[] = [];
    for (const tab of state.tabs) {
      if (tab.kind !== "growth") continue;
      const { selected, challenge, artifact } = resolveGrowthTab(data, tab);
      const title = selected?.name ?? challenge?.title ?? artifact?.title;
      if (title === undefined) {
        removed.push(tab.id);
        continue;
      }
      if (title !== tab.title) updateDoc(tab.id, { title });
    }
    if (removed.length) invalidateDocs(removed);
  }, [data, loadFailed, state.tabs, updateDoc, invalidateDocs]);

  const value = {
    data, tasks, taskStatus, loaded, loadFailed, bump, retry,
    quickCapture, setQuickCapture, visitJournal, journalRevision, takeJournalRequest,
    captureTask: () => showModule("growth", () => {
      if (view !== "today") setView("today");
      setQuickCapture(true);
    }),
    openNewArtifact, openTask, openNewTask, handleTaskToggled,
    setDeletingTask, setEvidenceTarget, setCapabilityModal, editChallenge, editArtifact, setReviewTarget,
    setResolveTarget, challengeGuards, updateArtifact, updateChallenge, filterDomainId, setFilterDomainId, setDeletingArtifact, setDeletingCapability,
    setDomainModalOpen, version, currentSeason, view, challengeFocus, setChallengeFocus, visit,
  };
  const dialogs = (
    <>
      <GrowthChallengeModal
        open={challengeEdit.open}
        challenge={challengeEdit.challenge}
        template={challengeEdit.template}
        capabilities={capabilities}
        domains={domains}
        currentSeason={currentSeason}
        defaultCapabilityId={challengeEdit.capabilityId}
        onClose={() => setChallengeEdit(current => ({ ...current, open: false }))}
        onSaved={handleChallengeSaved}
      />
      <GrowthResolveModal
        open={resolveTarget !== null}
        challenge={resolveTarget}
        onClose={() => showResolve(null)}
        onResolved={(result) => {
          showToast(t["growth.challengeRecordedToast"]);
          updateChallenge(result.challenge);
        }}
      />

      <GrowthCapabilityModal
        open={capabilityModal.open}
        capability={capabilityModal.capability}
        domains={domains}
        defaultDomainId={filterDomainId}
        onClose={() => setCapabilityModal({ open: false, capability: null })}
        onSaved={domainId => {
          // A new capability has no season link until its first challenge.
          if (!capabilityModal.capability && view === "challenges" && active &&
            (filters.lens === "season" || (filterDomainId !== null && filterDomainId !== domainId))) {
            workspace.updateFilters({ lens: "all", domainId });
          }
          bump();
        }}
      />

      <GrowthReviewModal
        open={reviewTarget !== null}
        capability={reviewTarget}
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
        defaultDate={taskModal.date}
        defaultTitle={taskModal.title}
        challenges={challenges}
        currentSeasonId={currentSeason?.id ?? null}
        capabilities={capabilities}
        domains={domains}
        onClose={() =>
          setTaskModal({ open: false, task: null, capabilityId: null, challengeId: null })
        }
        onSaved={() => {
          taskModal.onCreated?.();
          bump();
        }}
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
    </>
  );
  return { value, dialogs };
}

export const GrowthContext = createContext<ReturnType<typeof useGrowthController>["value"] | null>(null);

export function useGrowth() {
  const value = useContext(GrowthContext);
  if (!value) throw new Error("GrowthContext is missing");
  return value;
}
