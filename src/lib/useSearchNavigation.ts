import { useEffect, useState, type KeyboardEvent } from "react";

export function useSearchNavigation<Row extends { key: string }, Scope extends string>(
  rows: Row[], prefix: string, scopes: readonly Scope[], scope: Scope | null,
  choose: (next: Scope | null) => void, activate: (row: Row) => void,
  { columns = 1, autoSelectFirst = true } = {},
) {
  const [selected, setSelected] = useState("");
  const [revision, setRevision] = useState(0);
  const positions = new Map(rows.map((row, i) => [row.key, i]));
  const index = positions.get(selected) ?? (autoSelectFirst ? 0 : -1);
  const current = rows[index];
  const activeId = current ? prefix + index : undefined;
  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
  }, [activeId, current?.key, scope, revision, columns]);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key === "Tab") {
      event.preventDefault();
      const options = [null, ...scopes];
      choose(options[(options.indexOf(scope) + (event.shiftKey ? -1 : 1) + options.length) % options.length]);
      return;
    }
    const horizontal = columns > 1 && !event.shiftKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")
      && (!event.currentTarget.value || !!selected);
    if (horizontal || event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!rows.length) return;
      const forward = event.key === "ArrowDown" || event.key === "ArrowRight";
      const step = horizontal ? 1 : columns;
      const last = rows.length - 1;
      if (index < 0) {
        setSelected(rows[forward ? 0 : last].key);
        return;
      }
      const column = index % step;
      const next = forward ? index + step : index - step;
      const wrapped = forward ? column : last - (last - column) % step;
      setSelected(rows[next < 0 || next > last ? wrapped : next].key);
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
  return { positions, index, current, activeId, onKeyDown, reset, selectKey: setSelected };
}
