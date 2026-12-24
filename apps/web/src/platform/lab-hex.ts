// Línea T, T6: the University Uno labs as compiled files (make uno-gold), so that a guide with no
// build server (Lite) still runs the lab's own program. Colegio's are in content/colegio/projects.
const HEX = import.meta.glob<string>("../../../../packages/sim-core/fixtures/uno/{UNO,OBJ,SYS}-*.hex", { query: "?url", import: "default", eager: true });

/** The URL of a Uno lab's .hex, if the guide ships it. */
export const labHex = (board: string, lab: string): string | undefined =>
  board === "arduino-uno-r3" ? HEX[`../../../../packages/sim-core/fixtures/uno/${lab}.hex`] : undefined;
