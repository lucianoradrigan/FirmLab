// The tutorial library's own data for the PCB handbook's guided KiCad tutorials: the topic group a
// tutorial sits in, the tutorials worth doing first, the reference KiCad files it uses, and its
// generated video (`make tutorial-videos`, packs/courses/pcb-v12/kicad/tutorials/<video>). Their
// text, level and steps come from the handbook (domain/pcb/tutorials.ts); this file only places them.

export const TUTORIAL_GROUPS = ["basics", "libraries", "power", "signal", "verification", "projects"] as const;
export type TutorialGroup = (typeof TUTORIAL_GROUPS)[number];

export interface TutorialMeta {
  readonly group: TutorialGroup;
  /** Unit ids of the tutorials to do first. */
  readonly after: readonly string[];
  /** Reference KiCad projects in packs/courses/pcb-v12/kicad that the tutorial can be followed on. */
  readonly kicad?: readonly string[];
  /** The generated video's id (its folder under kicad/tutorials). */
  readonly video?: string;
  /** Its illustrated steps, when it has them (the folder of steps.json under kicad/tutorials). */
  readonly visual?: string;
}

const SCHEMATIC = "guided-kicad-mini-tutorial-a-hierarchical-sensor-node-schematic";
const LIBRARIES = "guided-kicad-mini-tutorial-portable-libraries-and-a-custom-qfn";
const STACKUP = "guided-kicad-mini-tutorial-make-the-physical-stackup-explicit";
const GROUND = "guided-kicad-mini-tutorial-gnd-reference-power-zones-and-return";
const THERMAL = "guided-kicad-mini-tutorial-design-a-thermal-via-array-without";
const CHARGER = "guided-kicad-laboratory-rechargeable-battery-mcp73831-charger";
const I2C = "guided-kicad-mini-tutorial-i-2c-pull-ups-connector-esd-and";
const SERIAL = "guided-kicad-laboratory-serial-link-routing-pull-ups-termination";
const DRC = "guided-kicad-mini-tutorial-enforce-a-real-rule-and-test-that-drc";
const GERBER = "guided-kicad-mini-tutorial-verified-gerber-drill-and-assembly";
const BUCK = "guided-kicad-mini-tutorial-compare-two-buck-converter-layouts";
const ADC_FILTER = "guided-kicad-mini-tutorial-adc-filter-reference-return-and-noise";
const ADC_LAB = "guided-kicad-laboratory-adc-noise-settling-filtering-and";
const CHALLENGE = "integrated-laboratory-challenge-battery-powered-sensor-node-with";
const USB = "guided-kicad-mini-tutorial-usb-2-0-differential-routing-with-a";
const RF = "guided-kicad-mini-tutorial-50-omega-rf-microstrip-and-connector";

const SHIELD = "devkitc-shield";

export const TUTORIAL_META: Readonly<Record<string, TutorialMeta>> = {
  [SCHEMATIC]: { group: "basics", after: [], kicad: [SHIELD], video: "first-schematic", visual: "first-schematic" },
  [STACKUP]: { group: "basics", after: [SCHEMATIC], kicad: [SHIELD], video: "board-stackup", visual: "board-stackup" },
  [LIBRARIES]: { group: "libraries", after: [SCHEMATIC], video: "portable-library", visual: "portable-library" },
  [THERMAL]: { group: "power", after: [GROUND], video: "thermal-vias", visual: "thermal-vias" },
  [CHARGER]: { group: "power", after: [THERMAL, LIBRARIES], video: "battery-charger", visual: "battery-charger" },
  [BUCK]: { group: "power", after: [GROUND, THERMAL], video: "buck-layout", visual: "buck-layout" },
  [GROUND]: { group: "signal", after: [STACKUP], kicad: [SHIELD], video: "gnd-return", visual: "gnd-return" },
  [I2C]: { group: "signal", after: [SCHEMATIC], kicad: [SHIELD], video: "i2c-front-end", visual: "i2c-front-end" },
  [SERIAL]: { group: "signal", after: [I2C, GROUND], video: "serial-links", visual: "serial-links" },
  [USB]: { group: "signal", after: [STACKUP, GROUND], video: "usb-pair", visual: "usb-pair" },
  [RF]: { group: "signal", after: [USB], video: "rf-line", visual: "rf-line" },
  [DRC]: { group: "verification", after: [STACKUP], kicad: [SHIELD, "devkitc-shield-drc-error"], video: "drc-walkthrough", visual: "drc-walkthrough" },
  [GERBER]: { group: "verification", after: [DRC], kicad: [SHIELD], video: "gerber-release", visual: "gerber-release" },
  [ADC_FILTER]: { group: "projects", after: [GROUND], video: "adc-filter", visual: "adc-filter" },
  [ADC_LAB]: { group: "projects", after: [ADC_FILTER], video: "adc-noise", visual: "adc-noise" },
  [CHALLENGE]: { group: "projects", after: [ADC_LAB, CHARGER, GERBER], video: "integrated-node", visual: "integrated-node" },
};
