import type { ProjectState } from "@/domain/integration";
import type { IotState } from "@/domain/iot";
import { scenarioNetwork } from "@/domain/iot-scenarios";

// Línea T, T6: the labs that run as a small project of their own, without touching the student's:
// which boards and wires each has, and where its programs are. IOT-10 and IOT-11 are networks.

const UNO = "arduino-uno-r3";
const S3 = "esp32-s3-devkitc1";
const PI = "raspberry-pi-5";

export type ProjectLabWay = "uno" | "esp32" | "crossed" | "straight";
export interface ProjectLabOption {
  readonly way: ProjectLabWay;
  /** The project, without its programs. */
  readonly state: ProjectState;
  /** board → its program under packs/firmware. */
  readonly sources: Readonly<Record<string, string>>;
}

const motor = (way: ProjectLabWay, board: string, pack: string, pins: Record<string, string>): ProjectLabOption => ({
  way,
  state: { boards: [board], links: [], increments: [], parts: [{ id: "motor", module: "dc-motor", board, pins }] },
  sources: { [board]: `${pack}/labs/OBJ-07/src/main.cpp` },
});

const talk = (way: ProjectLabWay, wires: readonly { from: string; to: string }[]): ProjectLabOption => ({
  way,
  state: { boards: [UNO, PI], links: [{ from: UNO, to: PI, bus: "uart", wires: [...wires] }], increments: [], parts: [] },
  sources: { [UNO]: "arduino-uno-r3/labs/UNO-07/src/main.cpp", [PI]: "arduino-uno-r3/labs/UNO-07/pi/main.py" },
});

/** The first option is the one the lab opens with. */
export const PROJECT_LABS: Readonly<Record<string, readonly ProjectLabOption[]>> = {
  "OBJ-07": [
    motor("uno", UNO, "arduino-uno-r3", { AIN1: "PD4", AIN2: "PD3", PWMA: "PD5", STBY: "PD2" }),
    motor("esp32", S3, "esp32-arduino", { AIN1: "10", AIN2: "11", PWMA: "12", STBY: "13" }),
  ],
  "UNO-07": [
    talk("straight", [{ from: "PD1", to: "GPIO14" }, { from: "PD0", to: "GPIO15" }]),
    talk("crossed", [{ from: "PD1", to: "GPIO15" }, { from: "PD0", to: "GPIO14" }]),
  ],
};

/** IOT-10: two ESP32-S3 indoors with several walls (26 dB), without shadowing: only what is taught. */
function reach(): IotState {
  const { nodes, links } = scenarioNetwork.line();
  return { nodes, links, radio: { env: "walls", sigmaDb: 0, extraLossDb: 26, seed: 1 } };
}

export const NETWORK_LABS: Readonly<Record<string, () => IotState>> = { "IOT-10": reach, "IOT-11": scenarioNetwork.hidden };
