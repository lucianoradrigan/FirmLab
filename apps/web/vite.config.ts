import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import babel from "@rolldown/plugin-babel";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { loadEnv } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";
import { BRAND } from "./src/config/brand.ts";
import { PYODIDE_VERSION } from "./src/features/emulator/pi/pyodide-version.ts";
import { contributorsPlugin } from "./tools/contributors/vite-plugin.ts";
import { firmwarePlugin } from "./tools/firmware/vite-plugin.ts";
import { CAPTURE_URL, CAPTURES, chunkFileNames, offlinePlugin, VIEWER, VIEWER_URL } from "./tools/offline/captures.ts";
import { pyodidePlugin } from "./tools/pyodide/vite-plugin.ts";
import { referencePlugin } from "./tools/reference/vite-plugin.ts";
import { theoryPlugin } from "./tools/theory/vite-plugin.ts";
import { tutorialVideosPlugin } from "./tools/tutorials/vite-plugin.ts";

// React Compiler memoizes components and hooks at build time, so the code stays free of
// hand-written useMemo/useCallback. `base: "./"` keeps every asset URL relative: the build
// works from any static host and in any subfolder, with no rewrite rules.
// FIRMWARE_DIR: the firmware checkout whose sources the code reader shows (build-time only).
export default defineConfig(({ mode }) => ({
  base: "./",
  plugins: [
    // The page's <title>, description and icon come from the brand (src/config/brand.ts).
    {
      name: "firmlab-brand",
      transformIndexHtml: (html: string) =>
        html.replaceAll("%BRAND_NAME%", BRAND.name).replaceAll("%BRAND_DESCRIPTION%", BRAND.description),
    },
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    firmwarePlugin({
      // FIRMWARE_REQUIRED=1 (the Docker image sets it) makes a missing firmware checkout an error.
      required: process.env.FIRMWARE_REQUIRED === "1",
      root: fileURLToPath(
        new URL(loadEnv(mode, process.cwd(), "").FIRMWARE_DIR || "../../upstream/esp-labs", import.meta.url),
      ),
      handbook: fileURLToPath(
        new URL("../../packs/courses/firmware-v9/source/lab_projects/09_expanded", import.meta.url),
      ),
      handbookFixes: fileURLToPath(new URL("../../packs/firmware/handbook-fixes", import.meta.url)),
      courseLabs: fileURLToPath(new URL("../../packs/firmware/arduino-uno-r3/labs", import.meta.url)),
      blocks: fileURLToPath(new URL("../../packs/blocks", import.meta.url)),
      extra: {
        "FOC-01": fileURLToPath(new URL("../../packs/wasm-labs/foc", import.meta.url)),
        // Línea P: the module and power labs, whose first program is the ESP32-S3's Arduino one.
        ...Object.fromEntries(
          readdirSync(new URL("../../packs/firmware/esp32-arduino/labs", import.meta.url))
            .filter((id) => /^(MOD|POT)-/.test(id))
            .map((id) => [id, fileURLToPath(new URL(`../../packs/firmware/esp32-arduino/labs/${id}`, import.meta.url))]),
        ),
      },
    }),
    // REFERENCE_FILE: Espressif's reference for the citation reader. Optional and NOT in this repo
    // (Espressif's copyright, see THIRD_PARTY_NOTICES.md): absent, citations link to Espressif's PDFs.
    referencePlugin({
      file: fileURLToPath(
        new URL(
          loadEnv(mode, process.cwd(), "").REFERENCE_FILE || "docs-llm/esp32-s3/ESP32-S3_REFERENCE.md",
          import.meta.url,
        ),
      ),
    }),
    // The course handbooks' figures, from packs/courses (only those the theory shows are emitted).
    // and their PDFs for the Book view (make theory-pdf; the public variant only).
    theoryPlugin({
      courses: fileURLToPath(new URL("../../packs/courses", import.meta.url)),
      pdfs: fileURLToPath(new URL("../../.cache/theory-pdf/public", import.meta.url)),
    }),
    // The KiCad tutorials' generated videos (make tutorial-videos), when this build has them.
    pyodidePlugin({
      pyodide: fileURLToPath(new URL("./node_modules/pyodide", import.meta.url)),
      wheels: fileURLToPath(new URL("./vendor/pi", import.meta.url)),
      version: PYODIDE_VERSION,
    }),
    tutorialVideosPlugin({ dir: fileURLToPath(new URL("../../.cache/tutorial-videos/public", import.meta.url)) }),
    // The about dialog thanks upstream's contributors. Fetching them calls the GitHub API, so it is
    // off unless CONTRIBUTORS_FETCH=1: builds must work without Internet (docs/arquitectura.md §2).
    contributorsPlugin({ repo: "agharsallah/esp-labs-web", enabled: process.env.CONTRIBUTORS_FETCH === "1" }),
    // Offline: a service worker precaches the app (every route, lesson, widget and language), the
    // lab code, the bench data and the reference text (~0.9 MB gzipped). The reference figures
    // (when a reference is configured) are cached the first time they are shown. Fonts are bundled.
    // `prompt`: a new deploy waits for the reader's "Reload" (features/offline), never mid-lesson.
    offlinePlugin(),
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      // Installable as an app: name and description from the brand, one scalable icon.
      manifest: {
        name: BRAND.name,
        short_name: BRAND.shortName,
        description: BRAND.description,
        lang: "en",
        start_url: "./",
        scope: "./",
        display: "standalone",
        background_color: "#0f1a14",
        theme_color: "#0f1a14",
        icons: [{ src: "icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
      },
      includeAssets: ["icon.svg"],
      workbox: {
        globPatterns: [
          "index.html",
          "assets/**/*.{js,css,woff2}",
          // Etapa 28.1.3: the front page's two captures, so it shows offline too.
          "assets/portada-*.webp",
          "firmware/*.json",
          "reference/index.json",
          "reference/sections/*.json",
        ],
        // The sensors' captures (data.csv, 2 MB each) are 4 of the 15 MB every visitor would download:
        // kept when a replay is first chosen, like Pyodide.
        globIgnores: [CAPTURES, VIEWER],
        navigateFallback: "index.html",
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: CAPTURE_URL,
            handler: "CacheFirst",
            options: { cacheName: "sensor-captures", expiration: { maxEntries: 20 } },
          },
          {
            urlPattern: VIEWER_URL,
            handler: "CacheFirst",
            options: { cacheName: "kicad-viewer", expiration: { maxEntries: 40 } },
          },
          {
            urlPattern: /\/reference\/images\//,
            handler: "StaleWhileRevalidate",
            options: { cacheName: "reference-images", expiration: { maxEntries: 300 } },
          },
          {
            // The handbooks' figures: the theory text itself is precached with the app (its JS chunks).
            urlPattern: /\/theory-media\//,
            handler: "StaleWhileRevalidate",
            options: { cacheName: "theory-media", expiration: { maxEntries: 400 } },
          },
          {
            // The handbooks' PDFs (9 and 15 MB): too big to precache. Network first, so a new build is
            // seen; once read they also open offline. The reader says so when one cannot load.
            urlPattern: /\/theory-pdf\//,
            handler: "NetworkFirst",
            options: { cacheName: "theory-pdf", expiration: { maxEntries: 8 } },
          },
          {
            // The tutorial videos' manifest, posters and captions. The videos themselves (under 1 MB
            // each, streamed with ranges) are left to the network.
            urlPattern: /\/tutorial-videos\/.*\.(?:json|jpg|vtt)$/,
            handler: "StaleWhileRevalidate",
            options: { cacheName: "tutorial-videos", expiration: { maxEntries: 40 } },
          },
          {
            // Pyodide (about 13 MB) is not precached: it loads when a Pi program first runs, then
            // stays (its folder is versioned, so a cached file never goes stale).
            urlPattern: /\/pyodide\/[\d.]+\//,
            handler: "CacheFirst",
            options: { cacheName: "pyodide", expiration: { maxEntries: 12 } },
          },
          {
            // The visual KiCad tutorials' pictures (s0-0-after-<hash>.webp): each kept once seen.
            urlPattern: /\/assets\/s\d+-\d+-[^/]+\.webp$/,
            handler: "CacheFirst",
            options: { cacheName: "tutorial-pictures", expiration: { maxEntries: 400 } },
          },
          {
            // The PCB reference project's drawings, 3D board and ZIP: hashed, so cached once seen.
            // The API (/api) is never cached: its answers depend on what the reader sends.
            urlPattern: /\/assets\/[^/]+\.(?:svg|glb|zip)$/,
            handler: "CacheFirst",
            options: { cacheName: "pcb-reference", expiration: { maxEntries: 40 } },
          },
        ],
      },
    }),
  ],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  build: {
    target: "es2023",
    // The maps are 36 MB nobody who learns here downloads. To debug a build: FIRMLAB_SOURCEMAPS=1.
    sourcemap: process.env.FIRMLAB_SOURCEMAPS === "1",
    rolldownOptions: {
      output: {
        chunkFileNames,
        // Long-lived vendor chunks: lesson code changes far more often than React does.
        codeSplitting: {
          groups: [
            { name: "react", test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: "router", test: /node_modules[\\/]react-router[\\/]/ },
            { name: "query", test: /node_modules[\\/]@tanstack[\\/]/ },
          ],
        },
      },
    },
  },
  // host: true so the dev server is reachable from outside its Docker container.
  // /api goes to the API (apps/api); building and emulating go to the runner (apps/runner), the
  // emulator over a WebSocket. The more specific prefixes come first: the proxy tries them in order.
  server: {
    port: 5180,
    host: true,
    proxy: {
      "/api/build": { target: process.env.RUNNER_URL ?? "http://localhost:8001", changeOrigin: false },
      "/api/runner": { target: process.env.RUNNER_URL ?? "http://localhost:8001", changeOrigin: false },
      "/api/emulate": { target: process.env.RUNNER_URL ?? "http://localhost:8001", changeOrigin: false, ws: true },
      "/api": { target: process.env.API_URL ?? "http://localhost:8000", changeOrigin: false },
    },
  },
  preview: { port: 4173, host: true },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    // Route tests render whole pages and their lazy chunks; a cold run transforms them first.
    testTimeout: 15_000,
    // The registries read the packs with import.meta.glob, and Vitest's disk cache keeps the list of
    // files a glob found: a new part or board would stay invisible to its own tests.
    fsModuleCache: false,
    // Tests keep upstream's behaviour (follow the browser, English in jsdom).
    env: { VITE_DEFAULT_LOCALE: "auto" },
    css: { modules: { classNameStrategy: "non-scoped" } },
  },
}));
