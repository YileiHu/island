import type { ReactNode } from "react";
import { LangProvider } from "./i18n";
import { ToastProvider } from "./lib/toast";
import { ThemeProvider } from "./theme/ThemeProvider";
import { SettingsProvider } from "./lib/settings";
import { ToolbarProvider } from "./components/toolbar/ToolbarProvider";
import { PdfDocumentsProvider } from "./components/pdf/PdfDocumentsProvider";
import { VaultLockProvider } from "./lib/vaultLock";
import { WorkspaceProvider } from "./lib/workspace/WorkspaceProvider";
import { ContextMenuProvider } from "./lib/useContextMenu";
import App from "./App";
import { loadLibraryRoots } from "./lib/api";

export async function workspaceEntry(overlays: ReactNode) {
  await loadLibraryRoots();
  return (
    <LangProvider>
      <ToastProvider>
        <SettingsProvider>
          <ThemeProvider>
            {overlays}
            <ToolbarProvider>
              <PdfDocumentsProvider>
                <VaultLockProvider>
                  <WorkspaceProvider>
                    <ContextMenuProvider>
                      <App />
                    </ContextMenuProvider>
                  </WorkspaceProvider>
                </VaultLockProvider>
              </PdfDocumentsProvider>
            </ToolbarProvider>
          </ThemeProvider>
        </SettingsProvider>
      </ToastProvider>
    </LangProvider>
  );
}
