import { useSyncExternalStore } from "react";
import { prefersReducedMotion, subscribeMotion } from "./motion";

export function useReducedMotion() {
  return useSyncExternalStore(subscribeMotion, prefersReducedMotion, () => true);
}
