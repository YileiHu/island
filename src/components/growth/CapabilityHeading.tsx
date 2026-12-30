import type { ReactNode } from "react";
import LaurelBranch from "./LaurelBranch";

export function CapabilityLaurels({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex min-w-0 max-w-full items-center justify-center gap-1 text-tertiary [&>svg]:h-8 [&>svg]:w-5 [&>svg]:shrink-0">
      <LaurelBranch />
      {children}
      <LaurelBranch mirror />
    </span>
  );
}
