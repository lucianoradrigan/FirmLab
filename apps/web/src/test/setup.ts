import { cleanup, configure, prettyDOM } from "@testing-library/react";
import { afterEach } from "vitest";
import { initI18n } from "@/i18n/i18n";

// Etapa 24.1: the start page opens the welcome page until a section is chosen. The tests of the
// pages as they were run as a reader who chose Universidad (platform/section.test.ts tests the rest).
// Written before any module creates its store, so it is what the section store reads.
if (typeof localStorage !== "undefined") localStorage.setItem("firmlab-section", JSON.stringify("universidad"));

// jsdom has no layout: give the few browser APIs the app calls a harmless stand-in. A test that
// runs in Node instead (`@vitest-environment node`: the Pi's Pyodide) has no DOM to patch.
if (typeof Element !== "undefined") {
  Element.prototype.scrollIntoView ??= function scrollIntoView() {};
  Element.prototype.scrollTo ??= function scrollTo() {};
  window.matchMedia ??= (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    }) as MediaQueryList;

  globalThis.ResizeObserver ??= class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

afterEach(() => cleanup());

// Route tests wait for lazily loaded pages; on a cold run (CI, a cleared cache) the first
// transform of a page and its chunks takes longer than testing-library's 1 s default.
//
// Etapa 17.1: testing-library builds every query error with a dump of the whole DOM, and a
// findBy*/waitFor builds one on each failed retry (every 50 ms) only to throw it away. On the big
// route pages that dump was most of a slow test's CPU time, which is why a few tests ran out of
// time in a full, busy run and passed alone. The dump is now made only when a test reads the
// message, which happens once, for the error that is reported.
configure({
  asyncUtilTimeout: 5000,
  getElementError(message, container) {
    const error = new Error();
    error.name = "TestingLibraryElementError";
    let full: string | undefined;
    Object.defineProperty(error, "message", {
      configurable: true,
      enumerable: false,
      get: () => (full ??= [message, prettyDOM(container)].filter(Boolean).join("\n\n")),
    });
    return error;
  },
});

// Components read their text through i18next; tests see the English source.
if (typeof window !== "undefined") await initI18n();
