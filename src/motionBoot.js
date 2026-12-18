// Inlined before first paint in the main window, quick capture and showcase.
(() => {
  const system = matchMedia("(prefers-reduced-motion: reduce)");
  const root = document.documentElement;
  let mode;
  try { mode = localStorage.getItem("ui_motion"); } catch {}
  function apply() {
    const reduce = mode === "off" || (mode !== "on" && system.matches);
    const next = reduce ? "reduce" : "full";
    if (root.dataset.motion === next) return;
    root.dataset.motion = next;
    window.dispatchEvent(new Event("island-motion-change"));
  }
  function updateVisibility() {
    root.toggleAttribute("data-motion-paused", document.hidden);
  }
  updateVisibility();
  document.addEventListener("visibilitychange", updateVisibility);
  system.addEventListener("change", apply);
  window.addEventListener("storage", event => {
    if (event.key !== "ui_motion") return;
    mode = event.newValue;
    apply();
  });
  window.addEventListener("island-motion-setting", event => {
    mode = event.detail;
    try { localStorage.setItem("ui_motion", mode); } catch {}
    apply();
  });
  apply();
})();
