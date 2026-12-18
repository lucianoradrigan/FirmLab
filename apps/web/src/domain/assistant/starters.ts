// PhD Radrigan's starter questions: four, two for the screen the student is on and two from elsewhere
// in the course (the other handbook, other boards), so the panel shows it answers about anything
// in the course whatever board is active (Etapa 11.5). Keys into the assistant namespace
// (starters.<key>); the texts may interpolate {{board}}.

export type StarterKey =
  | "labStuck"
  | "labWhy"
  | "pcbDrc"
  | "pcbTrace"
  | "theorySummary"
  | "boardPins"
  | "boardLabs"
  | "howLab"
  | "whichBoard"
  | "addBoard"
  | "emulated"
  | "noCode"
  | "pcbStackup"
  | "rpiGpio"
  | "stm32Pwm"
  | "canBus"
  | "colResistor"
  | "colMap"
  | "colSonar"
  | "colStuck";

function forScreen(pathname: string): readonly [StarterKey, StarterKey] {
  if (pathname.startsWith("/lessons/") && pathname.split("/").length > 2) return ["labWhy", "labStuck"];
  if (pathname.startsWith("/pcb")) return ["pcbDrc", "pcbTrace"];
  if (pathname.startsWith("/theory")) return ["theorySummary", "noCode"];
  if (pathname.startsWith("/boards") || pathname.startsWith("/datasheet")) return ["boardPins", "boardLabs"];
  return ["howLab", "whichBoard"];
}

/** Firmware, PCB and the other boards: the course-wide pair is the one farthest from the screen. */
function elsewhere(pathname: string): readonly [StarterKey, StarterKey] {
  if (pathname.startsWith("/pcb")) return ["stm32Pwm", "rpiGpio"];
  if (pathname.startsWith("/lessons")) return ["pcbStackup", "rpiGpio"];
  if (pathname.startsWith("/theory")) return ["pcbStackup", "canBus"];
  return ["pcbStackup", "stm32Pwm"];
}

/** Etapa 24.5: in Colegio, four questions about its projects (the course-wide ones are not its). */
const COLEGIO_STARTERS: readonly StarterKey[] = ["colStuck", "colResistor", "colMap", "colSonar"];

export function starterKeys(pathname: string, nivel: "universidad" | "colegio" = "universidad"): readonly StarterKey[] {
  if (nivel === "colegio") return COLEGIO_STARTERS;
  return [...forScreen(pathname), ...elsewhere(pathname)];
}
