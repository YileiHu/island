import { StrictMode, useEffect, useState, type CSSProperties } from "react";
import TooltipLayer from "./components/TooltipLayer";
import { createRoot } from "react-dom/client";
import { Plus, X, Zap } from "lucide-react";
import { LangProvider, useT } from "./i18n";
import { shortcutTitle } from "./lib/useShortcuts";
import { ThemeProvider } from "./theme/ThemeProvider";
import { ToastProvider, useToast } from "./lib/toast";
import Button from "./components/Button";
import Input from "./components/Input";
import { loadLibraryRoots } from "./lib/api";
import "./index.css";

const DRAG_REGION = { WebkitAppRegion: "drag" } as CSSProperties;
const NO_DRAG_REGION = { WebkitAppRegion: "no-drag" } as CSSProperties;

function QuickCaptureApp() {
  const { t } = useT();
  const showToast = useToast();
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Escape while an IME composition is active belongs to the IME.
      if (event.isComposing || event.key === "Process" || event.key !== "Escape") return;
      event.preventDefault();
      void window.desktop.closeQuickCapture();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const save = async () => {
    const clean = title.trim();
    if (!clean || busy) return;
    setBusy(true);
    try {
      await window.desktop.addGrowthTask({ title: clean });
      await window.desktop.quickCaptureSaved();
    } catch {
      showToast(t["common.saveFailed"], "error");
      setBusy(false);
    }
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-surface p-3 text-primary">
      <header className="flex flex-shrink-0 items-center gap-2" style={DRAG_REGION}>
        <Zap size={14} className="flex-shrink-0 text-[var(--accent-text)]" />
        <span className="truncate text-caption font-medium text-secondary">
          {t["growth.tasks.quickTitle"]}
        </span>
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => { void window.desktop.closeQuickCapture(); }}
          data-tooltip={shortcutTitle(t["common.close"], "Esc")}
          aria-label={t["common.close"]}
          className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-control text-muted transition-colors hover:bg-hover hover:text-primary"
          style={NO_DRAG_REGION}
        >
          <X size={14} strokeWidth={1.6} />
        </button>
      </header>

      <p className="mt-1 flex-shrink-0 text-caption text-tertiary">
        {t["growth.tasks.quickHint"]}
      </p>

      <div className="mt-2 flex items-center gap-2">
        <Input
          className="min-w-0 flex-1"
          autoFocus
          value={title}
          placeholder={t["growth.tasks.quickPlaceholder"]}
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void save();
            }
          }}
        />
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={busy || !title.trim()}
          title={shortcutTitle(t["growth.tasks.add"], "Enter")}
          aria-label={t["growth.tasks.add"]}
          onClick={() => void save()}
        >
          <Plus size={15} />
        </Button>
      </div>
    </div>
  );
}

void loadLibraryRoots().then(() => createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <LangProvider>
        <TooltipLayer />
        <ToastProvider>
          <QuickCaptureApp />
        </ToastProvider>
      </LangProvider>
    </ThemeProvider>
  </StrictMode>
));
