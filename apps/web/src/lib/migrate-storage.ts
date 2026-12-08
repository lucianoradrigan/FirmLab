import { migrateLegacyKeys } from "./legacy-keys";

// Imported first in main.tsx: the stores read localStorage when their modules load, so the old
// keys must already be copied by then.
try {
  migrateLegacyKeys(localStorage);
} catch {
  // No localStorage (private window, blocked site data): nothing to migrate.
}
