import { isModelledSensor } from "@firmlab/sim-core/sensors";
import { useTranslation } from "react-i18next";
import { createHashRouter, data, redirect } from "react-router";
import { RESOURCES_PATH, STUDY_PATH } from "@/content/study";
import { PROJECTS_PATH, projectPath } from "@/features/integration/paths";
import { chosenSection, fixedSection, sectionRedirect } from "@/platform/section";
import { syncBoardWithUrl } from "./board-url-sync";
import { syncLocaleWithUrl } from "./locale-url";
import { AppLayout } from "./AppLayout";
import { queryClient } from "./query-client";
import { RouteError } from "./RouteError";
import type { RouteErrorReason } from "./route-errors";
import { getModule } from "@/platform/module-registry";
import { refreshUserParts } from "@/platform/user-parts";
import { GuidedRoute, HomeRoute, homeLoader, LabsRoute, PortadaRoute } from "./routes/home-route";
import { LessonRoute, lessonLoader, trackLoader } from "./routes/lesson-route";

// A hash router: the guide is a static bundle that must work on any static host and in any
// subfolder, where nothing can rewrite deep paths to index.html. URLs look like
// #/lessons/R3?variant=v2 and are shareable.
function LoadingGuide() {
  const { t } = useTranslation();
  return <p className="visually-hidden">{t("app.loading")}</p>;
}

export const router = createHashRouter([
  {
    path: "/",
    Component: AppLayout,
    // Etapa 24.1: the welcome page the first time, the chosen section's start page after, and a
    // section fixed by the course server (platform/section.ts). Runs when the page changes, not
    // when only its query does (a filter on the page stays as immediate as it was).
    loader: ({ request }) => {
      const to = sectionRedirect(new URL(request.url).pathname, fixedSection(), chosenSection());
      return to ? redirect(to) : null;
    },
    shouldRevalidate: ({ currentUrl, nextUrl }) => currentUrl.pathname !== nextUrl.pathname,
    ErrorBoundary: RouteError,
    // First paint while the first lesson's content chunk loads (a few ms from cache).
    HydrateFallback: LoadingGuide,
    children: [
      {
        ErrorBoundary: RouteError,
        children: [
          { index: true, loader: homeLoader(queryClient), Component: HomeRoute },
          // Labs in three pages (Etapa 14.2): the entry, Guided and Projects. Static segments win
          // over lessons/:lessonId.
          { path: "lessons", loader: homeLoader(queryClient), Component: LabsRoute },
          // Etapa 28.1.3: the front page (it replaced 24.1's «¿Universidad o Colegio?», whose
          // address leads here: the layout's loader redirects it).
          { path: "inicio", Component: PortadaRoute },
          { path: "bienvenida", Component: PortadaRoute },
          {
            // Etapa 24: the Colegio section (14 to 18): the Uno and the Arduino language only.
            path: "colegio",
            lazy: async () => ({ Component: (await import("@/features/colegio/ColegioLayout")).ColegioLayout }),
            children: [
              { index: true, lazy: async () => ({ Component: (await import("@/features/colegio/ColegioHome")).ColegioHome }) },
              { path: "proyectos", lazy: async () => ({ Component: (await import("@/features/colegio/ProjectsPage")).ProjectsPage }) },
              { path: "proyectos/:projectId", lazy: async () => ({ Component: (await import("@/features/colegio/ProjectPage")).ProjectPage }) },
              { path: "crea", lazy: async () => ({ Component: (await import("@/features/colegio/CreatePage")).CreatePage }) },
              { path: "crea/:projectId", lazy: async () => ({ Component: (await import("@/features/colegio/CreatePage")).CreateEditor }) },
              { path: "piezas", lazy: async () => ({ Component: (await import("@/features/colegio/PartsPage")).PartsPage }) },
              { path: "piezas/:partId", lazy: async () => ({ Component: (await import("@/features/colegio/PartsPage")).ColegioPartPage }) },
              { path: "docentes", lazy: async () => ({ Component: (await import("@/features/colegio/TeachersPage")).TeachersPage }) },
              { path: "docentes/:projectId", lazy: async () => ({ Component: (await import("@/features/colegio/TeachersPage")).PlanPage }) },
              { path: "glosario", lazy: async () => ({ Component: (await import("@/features/colegio/GlossaryPage")).GlossaryPage }) },
            ],
          },
          { path: "lessons/guided", loader: homeLoader(queryClient), Component: GuidedRoute },
          {
            path: STUDY_PATH,
            lazy: async () => ({ Component: (await import("@/features/study/StudyPage")).StudyPage }),
          },
          {
            path: RESOURCES_PATH,
            lazy: async () => ({ Component: (await import("@/features/study/ResourcesPage")).ResourcesPage }),
          },
          { path: "tracks/:trackId", loader: trackLoader(queryClient) },
          {
            // The protocols the blocks speak (packs/protocols): a static path, so it wins over :lessonId.
            path: "lessons/protocols",
            lazy: async () => ({ Component: (await import("./routes/protocols-route")).IndexComponent }),
          },
          {
            path: "lessons/protocols/:protocolId",
            lazy: async () => {
              const route = await import("./routes/protocols-route");
              return { loader: route.protocolLoader, Component: route.PageComponent };
            },
          },
          { path: "lessons/:lessonId", loader: lessonLoader(queryClient), Component: LessonRoute },
          {
            // Reading a lab's code: same loader, its own lazily loaded screen.
            path: "lessons/:lessonId/code",
            loader: lessonLoader(queryClient),
            lazy: async () => ({ Component: (await import("./routes/code-route")).Component }),
          },
          {
            // Labs → Projects (Etapa 13.4): multi-board projects, built and saved by increments.
            // A static segment, so it wins over lessons/:lessonId.
            path: "lessons/projects",
            lazy: async () => ({ Component: (await import("./routes/integration-route")).HomeComponent }),
          },
          {
            path: "lessons/projects/:projectId",
            lazy: async () => ({ Component: (await import("./routes/integration-route")).ProjectComponent }),
          },
          // Where projects were before 13.4: old links and bookmarks keep working.
          { path: "integration", loader: ({ request }) => redirect(`${PROJECTS_PATH}${new URL(request.url).search}`) },
          {
            path: "integration/:projectId",
            loader: ({ request, params }) =>
              redirect(`${projectPath(params["projectId"] ?? "")}${new URL(request.url).search}`),
          },
          {
            // The section's first address: old links (#/chip/blocks/uart?ref=…) keep working.
            path: "chip/*",
            loader: ({ params, request }) =>
              redirect(`/datasheet/${params["*"] ?? ""}${new URL(request.url).search}`),
          },
          {
            // The chip pages: one lazily loaded module per page, sharing the chip section nav.
            path: "datasheet",
            lazy: async () => ({ Component: (await import("./routes/chip/chip-layout-route")).Component }),
            children: [
              { index: true, lazy: async () => ({ Component: (await import("./routes/chip/chip-home-route")).Component }) },
              { path: "pins", lazy: async () => ({ Component: (await import("./routes/chip/chip-pins-route")).Component }) },
              { path: "blocks", lazy: async () => ({ Component: (await import("./routes/chip/chip-atlas-route")).Component }) },
              {
                path: "blocks/:blockId",
                lazy: async () => {
                  const route = await import("./routes/chip/chip-block-route");
                  return { loader: route.blockLoader(queryClient), Component: route.Component };
                },
              },
              { path: "read", lazy: async () => ({ Component: (await import("./routes/chip/chip-read-route")).Component }) },
              { path: "inside", lazy: async () => ({ Component: (await import("./routes/chip/chip-inside-route")).Component }) },
            ],
          },
          {
            // The course handbooks' theory, converted from their LaTeX (packages/content-tools).
            path: "theory",
            lazy: async () => {
              const route = await import("./routes/theory-route");
              return { loader: route.homeLoader, Component: route.HomeComponent };
            },
          },
          {
            path: "theory/:courseId",
            lazy: async () => {
              const route = await import("./routes/theory-route");
              return { loader: route.courseLoader, Component: route.CourseComponent };
            },
          },
          {
            path: "theory/:courseId/:unitId",
            lazy: async () => {
              const route = await import("./routes/theory-route");
              return { loader: route.unitLoader, Component: route.UnitComponent };
            },
          },
          {
            // The PCB course in practice: KiCad tutorials, calculators, the reference project,
            // ERC/DRC of your project and the part search (the last two through the API).
            path: "pcb",
            lazy: async () => {
              const route = await import("./routes/pcb-route");
              return { loader: route.homeLoader, Component: route.HomeComponent };
            },
          },
          {
            // Etapa 15.2: the tutorial library on its own page; its filter is in the URL (?group=power).
            path: "pcb/tutorials",
            lazy: async () => {
              const route = await import("./routes/pcb-route");
              return { loader: route.homeLoader, Component: route.TutorialsComponent };
            },
          },
          {
            path: "pcb/tutorials/:unitId",
            lazy: async () => {
              const route = await import("./routes/pcb-route");
              return { loader: route.tutorialLoader, Component: route.TutorialComponent };
            },
          },
          {
            path: "pcb/calculators",
            lazy: async () => ({ Component: (await import("./routes/pcb-route")).CalculatorsComponent }),
          },
          {
            // One calculator per page, so the browser's Back returns to the list.
            path: "pcb/calculators/:calcId",
            lazy: async () => {
              const route = await import("./routes/pcb-route");
              return { loader: route.calculatorLoader, Component: route.CalculatorComponent };
            },
          },
          {
            // P8.5: small layout exercises checked in the page; ?ex=cut goes to one.
            path: "pcb/exercises",
            lazy: async () => ({ Component: (await import("./routes/pcb-route")).ExercisesComponent }),
          },
          {
            // P8.6: the handbook's failure modes and diagnosis cases, wrong board and corrected board; ?case=m04 opens one.
            path: "pcb/faults",
            lazy: async () => {
              const route = await import("./routes/pcb-route");
              return { loader: route.faultsLoader, Component: route.FaultsComponent };
            },
          },
          {
            path: "pcb/reference",
            lazy: async () => ({ Component: (await import("./routes/pcb-route")).ReferenceComponent }),
          },
          {
            path: "pcb/check",
            lazy: async () => ({ Component: (await import("./routes/pcb-route")).CheckComponent }),
          },
          {
            path: "pcb/parts",
            lazy: async () => ({ Component: (await import("./routes/pcb-route")).PartsComponent }),
          },
          {
            // Línea P: from the module to the chip on your own board (circuits checked, simulated and drawn).
            path: "circuits",
            lazy: async () => ({ Component: (await import("./routes/circuits-route")).HomeComponent }),
          },
          {
            path: "circuits/minimal",
            lazy: async () => ({ Component: (await import("./routes/circuits-route")).MinimalComponent }),
          },
          {
            path: "circuits/power",
            lazy: async () => ({ Component: (await import("./routes/circuits-route")).PowerComponent }),
          },
          {
            path: "circuits/power/:block",
            lazy: async () => {
              const route = await import("./routes/circuits-route");
              return { loader: route.powerBlockLoader, Component: route.PowerBlockComponent };
            },
          },
          {
            // The boards: one page per pack in packs/boards, and the list to pick yours from.
            path: "boards",
            lazy: async () => ({ Component: (await import("./routes/boards-route")).Component }),
          },
          {
            // Before boards/:boardId: the sensors on the boards and in the catalogue, with their currents.
            path: "boards/sensors",
            lazy: async () => ({ Component: (await import("./routes/sensors-sheet-route")).Component }),
          },
          {
            // Before boards/:boardId: the power calculator (a cycle's average current and battery life).
            path: "boards/power",
            lazy: async () => ({ Component: (await import("./routes/power-route")).Component }),
          },
          {
            // Before boards/:boardId: the boards picked in the gallery, side by side (opened in a new window).
            path: "boards/compare",
            lazy: async () => ({ Component: (await import("./routes/compare-route")).Component }),
          },
          {
            // Before boards/:boardId: "new" is the Add-a-board wizard, not a board's id.
            path: "boards/new",
            lazy: async () => ({ Component: (await import("./routes/board-new-route")).Component }),
          },
          {
            path: "boards/:boardId",
            lazy: async () => {
              const route = await import("./routes/board-route");
              return { loader: route.loader, Component: route.Component };
            },
          },
          {
            // How to use the platform (docs/help): also what PhD Radrigan links to.
            path: "help",
            lazy: async () => ({ Component: (await import("./routes/help-route")).IndexComponent }),
          },
          {
            path: "help/:helpId",
            lazy: async () => {
              const route = await import("./routes/help-route");
              return { loader: route.helpLoader, Component: route.PageComponent };
            },
          },
          {
            path: "settings",
            lazy: async () => ({ Component: (await import("./routes/settings-route")).Component }),
          },
          {
            // Etapa 17.6: the sensors with models, and the wizard to add one from a capture.
            path: "sensors",
            lazy: async () => ({ Component: (await import("./routes/sensors-route")).IndexComponent }),
          },
          {
            path: "sensors/:sensorId",
            loader: ({ params }) => {
              if (!isModelledSensor(params.sensorId ?? "")) throw data({ reason: "noPage" } satisfies RouteErrorReason, { status: 404 });
              return null;
            },
            lazy: async () => ({ Component: (await import("./routes/sensors-route")).SensorComponent }),
          },
          {
            path: "parts",
            lazy: async () => ({ Component: (await import("./routes/parts-route")).Component }),
          },
          {
            // Before parts/:partId: "new" is the Add-a-part wizard, not a part's id.
            path: "parts/new",
            lazy: async () => ({ Component: (await import("./routes/part-new-route")).Component }),
          },
          {
            // Línea P, P7.1: a chip of the student's own, from its table of registers.
            path: "parts/chip",
            lazy: async () => ({ Component: (await import("./routes/own-chip-route")).Component }),
          },
          {
            path: "parts/:partId",
            loader: async ({ params }) => {
              // A part added from the platform may not be listed yet (a link opened in a new tab).
              if (!getModule(params.partId ?? "")) await refreshUserParts();
              if (!getModule(params.partId ?? "")) throw data({ reason: "noPage" } satisfies RouteErrorReason, { status: 404 });
              return null;
            },
            lazy: async () => ({ Component: (await import("./routes/part-route")).Component }),
          },
          {
            path: "*",
            loader: () => {
              throw data({ reason: "noPage" } satisfies RouteErrorReason, { status: 404 });
            },
            Component: () => null,
          },
        ],
      },
    ],
  },
]);

// Every URL carries the language on screen (?lang=), so a copied link opens in it.
syncLocaleWithUrl(router);
// …and the active board (?board=), so every screen of a shared link shows the same board.
syncBoardWithUrl(router);
