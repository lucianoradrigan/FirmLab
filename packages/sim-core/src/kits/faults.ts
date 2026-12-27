// Línea P, P6: what the systems labs' faulty programs do (fixtures/kits, built by tools/lab-kits/faults.sh from the
// change each kit declares): the lines the student gets to diagnose, and a few readings of the plant beside them.
import type { DeviceState } from "../parts/devices.ts";
import { bootKit } from "./data.ts";

type Lab = ReturnType<typeof bootKit>;
/** Spanish, then English: a note is one line, «# español | English», and the page shows the reader's half. */
type Two = readonly [string, string];
interface Scene {
  readonly play: (l: Lab, look: (es: string, en: string) => void) => void;
  readonly show: (s: DeviceState) => Two;
}
const say = (l: Lab, line: string, ms: number) => {
  l.say(line);
  l.run(ms);
};
const SEEN = ["a la vista", "to the eye"] as const;
const whole = (v: unknown) => Math.round(Number(v));

export const SCENES: Readonly<Record<string, Scene>> = {
  "SYS-01": { play: (l, look) => { l.run(1200); look("multímetro", "multimeter"); }, show: (s) => [`pack ${s["volts"]} V`, `pack ${s["volts"]} V`] },
  "SYS-02": { play: (l, look) => { for (let i = 1; i <= 4; i++) { l.run(300); look(`${i * 300} ms`, `${i * 300} ms`); } }, show: (s) => [`eje a ${whole(s["rpm"])} rpm`, `shaft at ${whole(s["rpm"])} rpm`] },
  "SYS-03": { play: (l, look) => { l.run(2500); look(...SEEN); say(l, "va 1", 2500); look(...SEEN); }, show: (s) => { const turns = (Number(s["position"]) / 3200).toFixed(2); return [`el eje giró ${turns} vueltas en total`, `the shaft has turned ${turns} turns in all`]; } },
  "SYS-04": { play: (l, look) => { l.run(738); look("abriendo", "opening"); l.run(400); look("sosteniendo", "holding"); }, show: (s) => [`${whole(s["ma"])} mA, émbolo ${s["pulled"] === true ? "adentro" : "afuera"}`, `${whole(s["ma"])} mA, plunger ${s["pulled"] === true ? "in" : "out"}`] },
  "SYS-05": { play: (l, look) => { l.run(9000); look(...SEEN); say(l, "sigue", 9000); look(...SEEN); }, show: (s) => [`carro en ${whole(s["mm"])} mm`, `carriage at ${whole(s["mm"])} mm`] },
  "SYS-06": { play: (l, look) => { for (let i = 1; i <= 5; i++) { l.run(8000); look(`${i * 8} s`, `${i * 8} s`); } }, show: (s) => [`placa a ${whole(s["plate"])} °C`, `plate at ${whole(s["plate"])} °C`] },
  "SYS-07": {
    play: (l, look) => { l.run(3000); look("ESC", "ESC"); say(l, "gas 40", 2000); look("ESC", "ESC"); },
    show: (s) => { const [us, rpm, beeps] = [whole(s["us"]), whole(s["rpm"]), s["phase"] === "noMinimum"]; return [`pulso ${us} µs, ${rpm} rpm${beeps ? ", pita: no ha visto un mínimo" : ""}`, `pulse ${us} µs, ${rpm} rpm${beeps ? ", beeping: it has not seen a minimum" : ""}`]; },
  },
  "SYS-08": { play: (l, look) => { l.run(1500); look("osciloscopio", "oscilloscope"); say(l, "punto 120 40 60", 2500); look("osciloscopio", "oscilloscope"); }, show: (s) => [`salidas a ${s["hz"]} Hz`, `outputs at ${s["hz"]} Hz`] },
  "SYS-09": { play: (l, look) => { l.run(100); l.say("cuadrado"); while (!l.text().includes("cierre")) l.run(200); look("cinta métrica", "tape measure"); }, show: (s) => [`el robot quedó a ${whole(s["gap"])} mm de su partida`, `the robot ended ${whole(s["gap"])} mm from its start`] },
  "SYS-10": {
    play: (l, look) => { l.run(100); look(...SEEN); say(l, "home", 15_000); look(...SEEN); say(l, "ir 40", 500); },
    show: (s) => [`carro en ${whole(s["mm"])} mm, final de carrera ${s["home"] === true ? "tocado" : "sin tocar"}`, `carriage at ${whole(s["mm"])} mm, limit switch ${s["home"] === true ? "touched" : "not touched"}`],
  },
  "SYS-11": { play: (l, look) => { l.run(2500); look(...SEEN); }, show: () => ["el eje gira parejo, a 20 rpm", "the shaft turns evenly, at 20 rpm"] },
  "SYS-12": { play: (l, look) => { l.run(200); say(l, "ping 1", 200); say(l, "lee 1", 200); look("en el cable de datos", "on the data wire"); }, show: (s) => [`los servos oyeron ${s["packets"]} paquetes buenos y ${s["bad"]} malos`, `the servos heard ${s["packets"]} good packets and ${s["bad"]} bad ones`] },
  "SYS-13": { play: (l, look) => { l.run(3000); l.dev.input({ hold: 0 }); for (let s = 0; s < 30 && !l.state()["falls"]; s++) l.run(1000); look(...SEEN); }, show: (s) => [`inclinación ${whole(s["tilt"])}°, caídas: ${s["falls"]}`, `tilt ${whole(s["tilt"])}°, falls: ${s["falls"]}`] },
};

/** The monitor's lines, with what someone beside the bench would see, marked with «#». */
export function evidence(id: string): string {
  const scene = SCENES[id]!;
  const l = bootKit(id, {}, "kits");
  let out = "";
  let told = 0;
  scene.play(l, (es, en) => {
    const text = l.text().replaceAll("\r", "");
    out += text.slice(told);
    told = text.length;
    if (out && !out.endsWith("\n")) out += "\n";
    const [shown, seen] = scene.show(l.state());
    out += `# ${es}: ${shown} | ${en}: ${seen}\n`;
  });
  return out + l.text().replaceAll("\r", "").slice(told);
}
