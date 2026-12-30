import { StrictMode } from "react";
import TooltipLayer from "./components/TooltipLayer";
import { createRoot } from "react-dom/client";
import DataRootStartup from "./DataRootStartup";
import { LangProvider } from "./i18n";
import "./index.css";

async function mount() {
  const overlays = <TooltipLayer />;
  const startup = new URLSearchParams(location.search).has("data-root");
  const content = startup
    ? <LangProvider>{overlays}<DataRootStartup /></LangProvider>
    : await (await import("./workspaceEntry")).workspaceEntry(overlays);
  createRoot(document.getElementById("root")!).render(startup ? content : <StrictMode>{content}</StrictMode>);
}

// A rejected workspace import or initial read can outlive the window's load
// event. React's error boundary is not mounted yet, so keep the printed notice.
void mount().catch(error => {
  console.error("Could not start Island", error);
  document.getElementById("startup")?.setAttribute("data-failed", "");
});
