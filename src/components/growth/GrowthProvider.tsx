import { SEASON_RANKS, seasonRankDisplayIndex, seasonRankTotal } from "../../shared/seasonRank";
import { currentGrowthSeason, defaultGrowthSeason } from "../../lib/growth";
import { createContext, useContext, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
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
import { growthTabId, makeGrowthTab } from "../../lib/workspace/types";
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

// One snapshot and one dialog host for the module and every workspace pane.
function useGrowthController(active: boolean) {
  const { t } = useT();
  const showToast = useToast();
  const workspace = useWorkspace();
  const [data, setData] = useState<GrowthState | null>(null);
  const [tasks, setTasks] = useState<GrowthTasksPayload>({ open: [], completed: [] });
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const { state: { growthView: view }, setGrowthView: setView } = workspace;
  const challengeFocus = workspace.state.seasonId;
  const setChallengeFocus = useCallback((id: number | null) => {
    setView("challenges", id ?? defaultGrowthSeason(data?.seasons ?? [])?.id ?? null);
  }, [data, setView]);
  const [filterDomainId, setFilterDomainId] = useState<number | null>(null);
  const [challengeEdit, setChallengeEdit] = useState<{
    template?: GrowthChallenge;
    challenge: GrowthChallenge | null;
    capabilityId: number | null;
  } | null>(null);
  const editChallenge = useCallback((
    challenge: GrowthChallenge | null,
    capabilityId: number | null = null,
    template?: GrowthChallenge,
  ) => {
    setChallengeEdit({ challenge, capabilityId, template });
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
  const { openDoc, state, updateDoc, invalidateDocs, prepareClose, showModule } = workspace;
  const visit = useCallback((next: GrowthViewKey, seasonId: number | null = null) => {
    if (next !== view && next === "capabilities") setFilterDomainId(null);
    if (next === "challenges") setChallengeFocus(seasonId);
    else if (next !== view) setView(next);
    showModule("growth");
  }, [showModule, view, setView, setChallengeFocus]);
  const openChallenge = useCallback((item: GrowthChallenge) => {
    openDoc(makeGrowthTab("challenge", item.id, item.createdAt, item.title));
  }, [openDoc]);
  const openCapabilityById = useCallback((id: number) => {
    const item = data?.capabilities.find((entry) => entry.id === id);
    if (item) openDoc(makeGrowthTab("capability", id, item.createdAt, item.name));
  }, [openDoc, data]);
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
    openDoc(makeGrowthTab("artifact", artifact.id, artifact.createdAt, artifact.title));
  }, [openDoc]);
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
      invalidateDocs([growthTabId("artifact", target.id)]);
      setDeletingArtifact(null);
      bump();
    } catch {
      showToast(t["common.deleteFailed"], "error");
      throw new Error("delete failed");
    }
  }, [deletingArtifact, bump, showToast, t, invalidateDocs]);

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
    const calendar = window.desktop.onGrowthCalendarChanged(handler);
    const unlocked = window.desktop.onVaultUnlocked(handler);
    return () => {
      window.removeEventListener("growth-changed", handler);
      unsubscribe();
      calendar();
      unlocked();
    };
  }, [bump]);

  useEffect(() => {
    if (active) bump();
  }, [active, bump]);

  const domains = data?.domains ?? [];
  const capabilities = data?.capabilities ?? [];
  const challenges = data?.challenges ?? [];
  const artifacts = data?.artifacts ?? [];
  const updateChallenge = useCallback((updated: GrowthChallenge) => {
    setData((prev) => prev && ({
      ...prev, challenges: prev.challenges.map((item) => item.id === updated.id ? updated : item),
    }));
    bump();
  }, [bump]);
  const seasons = data?.seasons ?? [];
  const currentSeason = currentGrowthSeason(seasons);
  useEffect(() => {
    if (!active || view !== "challenges" || !loaded || loadFailed) return;
    if ((!seasons.length && challengeFocus === null) || seasons.some(item => item.id === challengeFocus)) return;
    setView("challenges", defaultGrowthSeason(seasons)?.id ?? null, true);
  }, [active, view, loaded, loadFailed, seasons, challengeFocus, setView]);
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
        growthTabId("capability", target.id),
        ...challenges.filter((item) => item.capabilityId === target.id).map((item) => growthTabId("challenge", item.id)),
        ...artifacts.filter((item) => item.capabilityId === target.id).map((item) => growthTabId("artifact", item.id)),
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
    data, tasks, loaded, loadFailed, bump, retry, capabilities, challenges, artifacts, domains, seasons,
    openChallenge, openCapabilityById, openArtifact, openNewArtifact, openTask, openNewTask, handleTaskToggled,
    setDeletingTask, setEvidenceTarget, setCapabilityModal, editChallenge, editArtifact, setReviewTarget,
    setResolveTarget, updateChallenge, filterDomainId, setFilterDomainId, setDeletingArtifact, setDeletingCapability,
    setDomainModalOpen, version, currentSeason, view, setView, challengeFocus, setChallengeFocus, visit,
  };
  const dialogs = (
    <>
      <GrowthChallengeModal
        open={challengeEdit !== null}
        challenge={challengeEdit?.challenge ?? null}
        template={challengeEdit?.template}
        capabilities={capabilities}
        domains={domains}
        currentSeason={currentSeason}
        defaultCapabilityId={challengeEdit?.capabilityId ?? null}
        onClose={() => setChallengeEdit(null)}
        onSaved={updateChallenge}
      />
      <GrowthResolveModal
        open={resolveTarget !== null}
        challenge={resolveTarget}
        onClose={() => setResolveTarget(null)}
        onResolved={(result) => {
          showToast(t["growth.challengeRecordedToast"]);
          updateChallenge(result.challenge);
          openChallenge(result.challenge);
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
    </>
  );
  return { value, dialogs };
}

const GrowthContext = createContext<ReturnType<typeof useGrowthController>["value"] | null>(null);

export function GrowthProvider({ active, children }: { active: boolean; children: ReactNode }) {
  const { value, dialogs } = useGrowthController(active);
  return <GrowthContext.Provider value={value}>{children}{dialogs}</GrowthContext.Provider>;
}

export function useGrowth() {
  const value = useContext(GrowthContext);
  if (!value) throw new Error("GrowthProvider is missing");
  return value;
}
