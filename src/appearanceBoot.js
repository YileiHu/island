// Runs inline before stylesheets and React. A reload keeps the same BrowserWindow
// arguments, so prefer that window's latest palette for an explicit reload.
(() => {
  const root = document.documentElement;
  let snapshot = window.desktop?.startupAppearance;
  try {
    if (!snapshot || performance.getEntriesByType("navigation")[0]?.type === "reload") {
      snapshot = JSON.parse(sessionStorage.getItem("island_appearance") || "null") || snapshot;
    }
  } catch { /* storage may be disabled */ }
  if (snapshot) {
    root.dataset.theme = snapshot.themeId;
    root.dataset.scheme = snapshot.mode;
    if (snapshot.decoration) root.dataset.decoration = snapshot.decoration;
    for (const [key, value] of Object.entries(snapshot.colors)) root.style.setProperty(key, value);
  }
  const mode = snapshot?.resolvedMode ?? "dark";
  root.dataset.mode = mode;
  root.style.colorScheme = mode;
})();
