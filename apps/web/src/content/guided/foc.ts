import type { GuidedStep } from "@/domain/guided";

// Línea T, T2d.2: FOC-01, step by step. The serial checks are lines packs/wasm-labs/foc/main.c prints.

export const FOC_STEPS: readonly GuidedStep[] = [
  {
    id: "transform",
    goal: "See the transforms close.",
    do: "In <b>Preview</b>, run the lab and read its first line.",
    expect: "An error near 1e-16: going there and back gives the same currents.",
    check: { kind: "serial", pattern: "ida y vuelta: error \\d\\.\\de-1\\d" },
    hints: ["Why are two numbers enough for three currents?"],
    why: "The three currents add up to zero, so one is redundant: Clarke makes them a vector. Park looks at it from the rotor, where a vector that turns stays still.",
  },
  {
    id: "align",
    goal: "Find the sensor's offset.",
    do: "Wait a second and a half and read the <code>alineado</code> line.",
    expect: "About 125 electrical degrees.",
    check: { kind: "serial", pattern: "alineado: desfase 12\\d\\.\\d" },
    hints: ["One turn of the shaft is 360 mechanical degrees. How many electrical ones?"],
    why: "7 pole pairs: 7 × 360. The program holds the field still, the magnet goes to it, and what the AS5600 reads there is the offset. Nobody glues the magnet exactly at zero.",
  },
  {
    id: "hold",
    goal: "Hold an angle.",
    do: "Let it reach 90° and then push the shaft with 20 mN·m.",
    expect: "It gives way a little, comes back, and iq stays near −0.24 A while d stays near 0.",
    check: { kind: "serial", pattern: "pedido=90 angulo=(89|90)\\." },
    hints: ["How much iq do 20 mN·m ask for, at 84 mN·m per ampere?"],
    why: "Only the q current gives torque, and torque is proportional to it. That is the point of FOC: a brushless motor controlled like a plain DC one.",
  },
  {
    id: "wrong",
    goal: "Spoil the alignment.",
    do: "Keep pushing with 20 mN·m, set the alignment error to 60° and compare d and q. Then set it to 180°.",
    expect: "At 60° it holds, but with twice the current and most of it in d. At 180° it runs away.",
    check: { kind: "manual" },
    hints: ["The cosine of 60° is a half. And of 180°?"],
    why: "Useful torque falls with the cosine of the error. Past 90° it changes sign: every correction pushes the wrong way, so the error grows.",
  },
];
