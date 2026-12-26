import { defineConfig } from "vitest/config";

// The tests emulate a real CPU (avr8js) for seconds of simulated time: alone, the slowest take 3 to
// 5 s, and with every file running at once (Etapa 24 added ten Colegio projects) they need more than
// vitest's default 5 s. Only the time allowed changes, never what is checked.
export default defineConfig({
  // Several tests emulate more than ten seconds of a Uno: with every file at once they came to 22 s.
  test: { testTimeout: 40_000 },
});
