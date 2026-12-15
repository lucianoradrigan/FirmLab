// Etapa 18.1: a vitest reporter for the watchdog (watchdog.mjs). It appends one line per test
// file that starts and ends to the file in VITEST_WATCHDOG_FILE, so whoever kills a run that hung
// can say which files never finished.
import { appendFileSync } from "node:fs";

const file = process.env.VITEST_WATCHDOG_FILE;
const note = (what, module) => {
  if (file) appendFileSync(file, `${what} ${module.relativeModuleId ?? module.moduleId}\n`);
};

export default class WatchdogReporter {
  onTestModuleStart(module) {
    note("start", module);
  }

  onTestModuleEnd(module) {
    note("end", module);
  }
}
