import type { ReactNode } from "react";
import IslandHorizon from "./IslandHorizon";
import desk from "./Desk.module.css";

/** Full-window notices also work before the workspace providers are ready. */
export default function WindowNotice({ title, message, children }: { title: string; message: ReactNode; children: ReactNode }) {
  return (
    <main className={`${desk.materials} ${desk.desk} relative flex h-screen overflow-y-auto p-5 text-center text-primary`}>
      <div className={`${desk.stock} relative m-auto flex w-full max-w-lg flex-col items-center rounded-control px-6 py-8 [background-image:var(--paper-light)] [--fiber:.28] [@media(max-height:400px)]:py-4`}>
        <IslandHorizon className="mb-5 w-full max-w-xs [@media(max-height:480px)]:max-w-48 [@media(max-height:400px)]:hidden" />
        <div role="status" aria-atomic="true" className="w-full text-balance">
          <h1 className="text-2xl font-semibold leading-tight tracking-wide [font-family:var(--font-display)]">{title}</h1>
          {message}
        </div>
        {children}
      </div>
    </main>
  );
}
