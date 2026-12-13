import { useSyncExternalStore } from "react";

interface ReaderState {
  page: number;
  pages: number;
  zoom: number;
  spread: boolean;
}

// Session only. The shelf can stay mounted behind a document tab.
const states = new Map<number, ReaderState>();
const listeners = new Set<() => void>();

export function getReaderState(id: number) {
  return states.get(id);
}

export function saveReaderState(id: number, state: ReaderState) {
  states.set(id, state);
  for (const notify of listeners) notify();
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
}

export function useReaderState(id: number) {
  return useSyncExternalStore(subscribe, () => getReaderState(id));
}
