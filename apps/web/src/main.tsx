// First: keys saved under the platform's old name are copied before any store reads them.
import "@/lib/migrate-storage";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@/app/App";
import { initI18n } from "@/i18n/i18n";
import { createLogger, errorData } from "@/lib/logger";
import { initMotion } from "@/lib/motion";
import { initTheme } from "@/lib/theme";
import { loadLocalConfig } from "@/platform/services";
import { refreshUserBoards } from "@/platform/user-boards";
import { refreshUserParts } from "@/platform/user-parts";
// Fonts ship with the app (no Google Fonts request): Archivo with its width axis, Plex Mono 400–600.
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import "@/styles/tokens.css";
import "@/styles/base.css";

const log = createLogger("app");

// Anything that escapes React (event handlers, timers, promises) still reaches the log stream.
window.addEventListener("error", (e) =>
  log.error("uncaught error", errorData(e.error ?? e.message)),
);
window.addEventListener("unhandledrejection", (e) =>
  log.error("unhandled rejection", errorData(e.reason)),
);

initTheme();
initMotion();
// The reader's language, its direction and its interface text are in place before the first paint,
// and so is a local launcher's course server (local-config.json, Etapa 12.1), read meanwhile.
await Promise.all([initI18n(), loadLocalConfig()]);
// Boards and parts added through the web: the last list is drawn at once, the API's answer follows.
void refreshUserBoards();
void refreshUserParts();

const container = document.getElementById("root");
if (!container) throw new Error("index.html is missing #root");

createRoot(container, {
  onUncaughtError: (error, info) =>
    log.error("render error", { ...errorData(error), componentStack: info.componentStack }),
  onCaughtError: (error) => log.warn("render error caught by a boundary", errorData(error)),
}).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
log.info("platform started");
