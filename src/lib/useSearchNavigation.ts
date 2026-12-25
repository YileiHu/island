import { useEffect, useState, type KeyboardEvent } from "react";

export function useSearchNavigation<Row extends { key: string }, Scope extends string>(
  rows: Row[], prefix: string, scopes: readonly Scope[], scope: Scope | null,
  choose: (next: Scope | null) => void, activate: (row: Row) => void,
  columns = 1,
) {
  const [selected, setSelected] = useState("");
  const [revision, setRevision] = useState(0);
  const positions = new Map(rows.map((row, i) => [row.key, i]));
  const index = positions.get(selected) ?? 0;
  const current = rows[index];
  const activeId = current ? prefix + index : undefined;
  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
  }, [activeId, current?.key, scope, revision]);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key === "Tab") {
      event.preventDefault();
      const options = [null, ...scopes];
      choose(options[(options.indexOf(scope) + (event.shiftKey ? -1 : 1) + options.length) % options.length]);
    } else if (columns > 1 && !event.shiftKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")
      && (!event.currentTarget.value || selected)) {
      event.preventDefault();
      const delta = event.key === "ArrowRight" ? 1 : -1;
      if (rows.length) setSelected(rows[(index + rows.length + delta) % rows.length].key);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const down = event.key === "ArrowDown";
      const column = index % columns;
      const last = rows.length - 1;
      const next = down ? index + columns : index - columns;
      const wrapped = down ? column : last - (last - column) % columns;
      if (rows.length) setSelected(rows[next < 0 || next > last ? wrapped : next].key);
    } else if (event.key === "Enter" && current) {
      event.preventDefault();
      activate(current);
    }
  }
  function reset() {
    setSelected("");
    // The top hit may stay the same after filtering a manually scrolled list.
    setRevision(value => value + 1);
  }
  return { positions, current, activeId, onKeyDown, reset, selectKey: setSelected };
}
