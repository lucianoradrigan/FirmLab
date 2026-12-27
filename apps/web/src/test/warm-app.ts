// C2.1: the whole app, loaded once before the tests that open it through its router.
//
// With an empty transform cache (a new checkout, CI, a change of the lockfile) the first of those tests
// also paid for transforming every module: 11 s alone, over 15 s beside other files. It then ran out of
// time before it could keep its router, so nobody disposed of it: it went on following the shared URL,
// took the next board a test chose and wrote it back (?board=nucleo-g474re) into every later test. That
// is why quick tests waited 15 s for a page of another board, and failed in groups. Here the loading has
// its own step, its router is disposed of, and the tests keep their limits.
const PAGES = import.meta.glob(["../app/routes/**/*-route.tsx", "../features/{colegio,study}/*{Page,Home,Layout}.tsx", "../content/lessons/*.ts", "../content/chip/index.ts"]);
// What the pages fetch once they are open: the texts of each language and the index of the theory.
const TEXTS = import.meta.glob(["../locales/*/*.json", "../locales/es/content/**/*.json", "../../../../packs/courses/*/theory/index.json", "../../../../packs/courses/*/theory/es/titles.json"]);

/** For `beforeAll(warmApp, WARM_MS)`. */
export async function warmApp(): Promise<void> {
  const [{ router }] = await Promise.all([import("@/app/router"), import("@/app/App"), ...Object.values({ ...PAGES, ...TEXTS }).map((load) => load())]);
  router.dispose();
}

export const WARM_MS = 120_000;

/** For `afterEach(leaveApp)`: the router of the test that ends stops following the shared URL. */
export async function leaveApp(): Promise<void> {
  (await import("@/app/router")).router.dispose();
}
