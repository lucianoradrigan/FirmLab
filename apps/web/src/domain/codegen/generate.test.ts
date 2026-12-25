import { mkdirSync, writeFileSync } from "node:fs";
import type { Framework } from "@firmlab/pack-schema/variants";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { sourcesFrom } from "@/platform/codegen-sources";
import { catalog } from "@/platform/module-registry";
import type { ProjectState } from "../integration";
import { diffLines, diffSize } from "./diff";
import { EXAMPLES } from "./examples";
import { generateProject, projectFiles } from "./generate";
import { pinRef } from "./plan";
import { qemuLimits, readsAdc, runnerFiles } from "./runner";

const BLOCKS = import.meta.glob<string>(
  ["../../../../../packs/blocks/*/*.{c,h,py,proto,conf,yaml}", "../../../../../packs/blocks/*/CMakeLists.txt", "../../../../../packs/blocks/*/include/*.h"],
  { query: "?raw", import: "default", eager: true },
);
const TEMPLATES = import.meta.glob<string>(
  ["../../../../../packs/firmware/nucleo-g474re/platformio.ini", "../../../../../packs/firmware/nucleo-g474re/src/main.c", "../../../../../packs/firmware/nucleo-g474re/include/main.h"],
  { query: "?raw", import: "default", eager: true },
);
const src = sourcesFrom(BLOCKS, TEMPLATES);
const PACK_INIS = import.meta.glob<string>(
  ["../../../../../packs/firmware/esp32-arduino/platformio.ini", "../../../../../packs/firmware/nucleo-g474re-arduino/platformio.ini"],
  { query: "?raw", import: "default", eager: true },
);
const gen = (name: string, state: ProjectState, frameworks?: Readonly<Record<string, Framework>>) =>
  generateProject(state, catalog, src, { name, moduleText: (m) => m.name, ...(frameworks ? { frameworks } : {}) });

describe("the code generator (Etapa 20.4)", () => {
  it("names each board's pins as its toolchain does", () => {
    const esp = catalog.board("esp32-s3-devkitc1");
    const uno = catalog.board("arduino-uno-r3");
    const nucleo = catalog.board("nucleo-g474re");
    const pi = catalog.board("raspberry-pi-5");
    if (!esp || !uno || !nucleo || !pi) throw new Error("boards");
    expect(pinRef(esp, "8").gpio).toBe(8);
    expect(pinRef(uno, "PB5").arduino).toBe("13");
    expect(pinRef(uno, "PC0").arduino).toBe("A0");
    expect(pinRef(nucleo, "PA5")).toMatchObject({ port: "A", bit: 5 });
    expect(pinRef(pi, "GPIO17").gpio).toBe(17);
  });

  for (const [id, ex] of Object.entries(EXAMPLES)) {
    it(`generates «${ex.name}» with no wiring error`, () => {
      const r = gen(ex.name, ex.state, ex.frameworks);
      if (!r.ok) throw new Error(r.errors.join(", "));
      expect(r.boards.length).toBe(ex.state.boards.length);
      for (const b of r.boards) {
        expect(b.files[b.main], `${id}/${b.board}`).toBeTruthy();
        expect(b.files["LEEME.md"]).toContain("## Compilar y cargar");
        expect(b.notes.filter((n) => n.startsWith("Falta")), `${id}/${b.board}`).toEqual([]);
      }
      // CODEGEN_OUT: tools/codegen/build-examples.sh builds each one in Docker.
      const out = process.env["CODEGEN_OUT"];
      if (out) {
        for (const [path, text] of Object.entries(projectFiles(ex.name, r.boards))) {
          const file = join(out, id, path);
          mkdirSync(dirname(file), { recursive: true });
          writeFileSync(file, text);
        }
      }
    });
  }

  it("takes the pins from the wiring: change a wire and the code changes", () => {
    const ex = EXAMPLES["esp32"];
    if (!ex) throw new Error("example");
    const a = gen(ex.name, ex.state);
    const moved: ProjectState = { ...ex.state, parts: (ex.state.parts ?? []).map((p) => (p.module === "led" ? { ...p, pins: { ANODE: "7" } } : p)) };
    const b = gen(ex.name, moved);
    if (!a.ok || !b.ok) throw new Error("generate");
    const before = a.boards[0]?.files["main/board_pins.h"] ?? "";
    const after = b.boards[0]?.files["main/board_pins.h"] ?? "";
    expect(before).toContain("#define LED_ANODE  4");
    expect(after).toContain("#define LED_ANODE  7");
    expect(diffSize(diffLines(before, after))).toEqual({ add: 1, del: 1 });
  });

  it("generates nothing while the checks find an error", () => {
    const ex = EXAMPLES["esp32"];
    if (!ex) throw new Error("example");
    const broken: ProjectState = { ...ex.state, parts: [...(ex.state.parts ?? []), { id: "x", module: "led", board: "esp32-s3-devkitc1", pins: { ANODE: "4" } }] };
    const r = gen(ex.name, broken);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toContain("wiring:pinTaken");
  });

  it("writes the sensor network: two nodes publish protobuf over MQTT, the Pi subscribes and stores", () => {
    const ex = EXAMPLES["sensor-network"];
    if (!ex) throw new Error("example");
    const r = gen(ex.name, ex.state);
    if (!r.ok) throw new Error(r.errors.join(", "));
    const esp = r.boards.find((b) => b.family === "esp-idf");
    const pi = r.boards.find((b) => b.family === "python");
    expect(esp?.blocks).toEqual(expect.arrayContaining(["firmlab-wifi", "firmlab-mqtt", "telemetry-proto", "bme688", "firmlab-i2c"]));
    expect(esp?.files["main/app_main.c"]).toContain("telemetry_encode");
    expect(esp?.files["main/app_main.c"]).toContain(`firmlab_mqtt_publish("firmlab/" NODE_NAME "/telemetria"`);
    expect(esp?.files["main/net_config.h"]).toContain(`#define NODE_NAME          "nodo-1"`);
    expect(esp?.notes.join(" ")).toContain("nodo-1, nodo-2");
    expect(esp?.files["components/telemetry-proto/telemetry_pb.c"]).toBeTruthy();
    expect(pi?.files["main.py"]).toContain("connect(BROKER, on_telemetry=show, store=store)");
    expect(pi?.files["requirements.txt"]).toContain("paho-mqtt==2.1.0");
    expect(pi?.files["telemetry_subscriber.py"]).toBeTruthy();
  });

  it("sends the Uno and the NUCLEO to the runner with flat source names", () => {
    const uno = gen("u", EXAMPLES["uno"]?.state ?? { boards: [], links: [], increments: [] });
    const nucleo = gen("n", EXAMPLES["nucleo"]?.state ?? { boards: [], links: [], increments: [] });
    const pi = gen("p", EXAMPLES["pi"]?.state ?? { boards: [], links: [], increments: [] });
    if (!uno.ok || !nucleo.ok || !pi.ok) throw new Error("generate");
    expect(Object.keys(runnerFiles(uno.boards[0] as never) ?? {}).sort()).toEqual(["bme688.c", "bme688.h", "main.cpp", "sensor_bus.h"]);
    expect(Object.keys(runnerFiles(nucleo.boards[0] as never) ?? {})).toEqual(expect.arrayContaining(["project.c", "project_pins.h", "sensor_bus.h"]));
    expect(runnerFiles(nucleo.boards[0] as never)).not.toHaveProperty("main.c");
    expect(runnerFiles(pi.boards[0] as never)).toBeNull();
  });

  it("drives the IM-V2's own RGB LED by the LEDC, active low, as the owner's imv2_led (Etapa 21.5)", () => {
    const ex = EXAMPLES["imv2"];
    if (!ex) throw new Error("example");
    const r = gen(ex.name, ex.state);
    if (!r.ok) throw new Error(r.errors.join(", "));
    const files = r.boards[0]?.files ?? {};
    const c = files["main/app_main.c"] ?? "";
    expect(files["main/board_pins.h"]).toContain("#define BOARD_LED_0  4   /* LED1 R, red, activo en bajo */");
    expect(files["main/board_pins.h"]).toContain("#define BOARD_LED_2  6   /* LED1 B, blue, activo en bajo */");
    expect(c).toContain("static const bool board_led_low[3] = {true, true, true};");
    expect(c).toContain("board_led_low[i] ? 256 - duty : duty");
    expect(c).toContain(".timer_num = LEDC_TIMER_1");
    expect(c).toContain("board_rgb(0, 0, 255);");
    expect(c).toContain("board_rgb(0, (seq & 1) ? 255 : 0, 0);");
    expect(files["main/CMakeLists.txt"]).toContain("esp_driver_ledc");
    // A board without its own LEDs in its kit gets none.
    const plain = gen("e", EXAMPLES["esp32"]?.state ?? { boards: [], links: [], increments: [] });
    if (!plain.ok) throw new Error("generate");
    expect(plain.boards[0]?.files["main/app_main.c"]).not.toContain("board_led");
  });

  it("leaves a board LED alone when the project wires its pin to a part", () => {
    // The ESP32 example wires its LED part to GPIO 4; a board LED there is the part's, and GPIO 15 is free.
    const ex = EXAMPLES["esp32"];
    if (!ex) throw new Error("example");
    const withLeds = {
      ...catalog,
      onboardLeds: (id: string) =>
        id === "esp32-s3-devkitc1"
          ? [
              { label: "LED A", pin: "4", activeLow: false },
              { label: "LED B", pin: "15", activeLow: false },
            ]
          : [],
    };
    const r = generateProject(ex.state, withLeds, src, { name: ex.name, moduleText: (m) => m.name });
    if (!r.ok) throw new Error(r.errors.join(", "));
    const c = r.boards[0]?.files["main/app_main.c"] ?? "";
    expect(c).toContain("static const bool board_led_low[1] = {false};");
    expect(r.boards[0]?.files["main/board_pins.h"]).toContain("#define BOARD_LED_0  15   /* LED B */");
    expect(c).not.toContain("board_rgb");
    expect(c).toContain("board_led(0, (seq & 1) ? 255 : 0);");
  });

  it("diffs by lines", () => {
    expect(diffLines("a\nb\nc", "a\nx\nc")).toEqual([
      { op: "same", text: "a" },
      { op: "del", text: "b" },
      { op: "add", text: "x" },
      { op: "same", text: "c" },
    ]);
  });

  // Etapa 22: the generator can write an Arduino core instead of the board's own framework.
  it("writes Arduino-ESP32 and STM32duino sketches with their pins and PlatformIO project", () => {
    const esp = gen("e", EXAMPLES["esp32-arduino"]?.state ?? { boards: [], links: [], increments: [], parts: [] }, { "esp32-s3-devkitc1": "esp32-arduino" });
    if (!esp.ok) throw new Error(esp.errors.join());
    const b = esp.boards[0];
    expect(b?.family).toBe("arduino");
    const ino = b?.files[b.main] ?? "";
    expect(ino).toContain("#define LED_ANODE 4");
    expect(ino).toContain("Wire.begin(I2C_SDA, I2C_SCL, 100000);");
    expect(ino).toContain("de 4095");
    expect(ino).toContain("delay(ms + 1);");
    expect(b?.files["platformio.ini"]).toContain("src_dir = e");
    expect(b?.files["LEEME.md"]).toContain("Arduino-ESP32");
    // Línea T, T2.7: the runner builds it, and it runs in QEMU.
    expect(Object.keys((b && runnerFiles(b)) ?? {})).toContain("main.cpp");

    const st = gen("s", EXAMPLES["nucleo-arduino"]?.state ?? { boards: [], links: [], increments: [], parts: [] }, { "nucleo-g474re": "stm32-arduino" });
    if (!st.ok) throw new Error(st.errors.join());
    const n = st.boards[0];
    expect(n?.files[n.main]).toContain("#define LED_ANODE PA5");
    expect(n?.files[n.main]).toContain("Wire.setSDA(I2C_SDA);");
    expect(n?.files["platformio.ini"]).toContain("-DSERIAL_UART_INSTANCE=2");
  });

  it("says what an ESP32 project uses that QEMU does not have, before compiling (Línea T, T2.7)", () => {
    const b = "esp32-s3-devkitc1";
    const part = (id: string, module: string, pins: Record<string, string>) => ({ id, module, board: b, pins });
    const state = {
      boards: [b],
      links: [],
      increments: [],
      parts: [part("l", "led", { ANODE: "4" }), part("p", "potentiometer", { WIPER: "1" }), part("m", "dc-motor", { AIN1: "10", AIN2: "11", PWMA: "12", STBY: "13" })],
      code: { [b]: '#include <WiFi.h>\nvoid setup() {}\nvoid loop() { analogRead(1); analogContinuousRead(NULL, 0); }' },
    };
    expect(qemuLimits(state, b, catalog.module)).toEqual([{ kind: "code", uses: "adc" }, { kind: "code", uses: "wifi" }]);
    // C3.1: a potentiometer and analogRead run: QEMU has a model of the ADC's single reads.
    expect(qemuLimits({ ...state, code: { [b]: "void loop() { analogRead(1); }" } }, b, catalog.module)).toEqual([]);
    expect(qemuLimits({ ...state, parts: state.parts.slice(0, 1), code: {} }, b, catalog.module)).toEqual([]);
    // C2.10: who must be told when the server's image has no ADC yet.
    expect(readsAdc({ ...state, code: {} }, b, catalog.module)).toBe(true);
    expect(readsAdc({ ...state, parts: state.parts.slice(0, 1) }, b, catalog.module)).toBe(true);
    expect(readsAdc({ ...state, parts: state.parts.slice(0, 1), code: {} }, b, catalog.module)).toBe(false);
    expect(readsAdc(state, "arduino-uno-r3", catalog.module)).toBe(false);
  });

  it("keeps each board's own framework when none is picked (the Uno's sketch has no platformio.ini)", () => {
    const uno = gen("u", EXAMPLES["uno"]?.state ?? { boards: [], links: [], increments: [], parts: [] });
    if (!uno.ok) throw new Error(uno.errors.join());
    expect(uno.boards[0]?.files["platformio.ini"]).toBeUndefined();
    expect(uno.boards[0]?.files[uno.boards[0].main]).toContain("  delay(ms);");
    const esp = gen("e", EXAMPLES["esp32"]?.state ?? { boards: [], links: [], increments: [], parts: [] });
    expect(esp.ok && esp.boards[0]?.family).toBe("esp-idf");
    // An Arduino core the board does not have is ignored.
    const odd = gen("u", EXAMPLES["uno"]?.state ?? { boards: [], links: [], increments: [], parts: [] }, { "arduino-uno-r3": "stm32-arduino" });
    expect(odd.ok && odd.boards[0]?.files["platformio.ini"]).toBeUndefined();
  });

  it("pins the same toolchains as the variant packs", () => {
    const espPack = PACK_INIS["../../../../../packs/firmware/esp32-arduino/platformio.ini"] ?? "";
    const stPack = PACK_INIS["../../../../../packs/firmware/nucleo-g474re-arduino/platformio.ini"] ?? "";
    const esp = gen("e", EXAMPLES["esp32-arduino"]?.state ?? { boards: [], links: [], increments: [], parts: [] }, { "esp32-s3-devkitc1": "esp32-arduino" });
    const st = gen("s", EXAMPLES["nucleo-arduino"]?.state ?? { boards: [], links: [], increments: [], parts: [] }, { "nucleo-g474re": "stm32-arduino" });
    const platform = (ini: string) => /^platform = (.+)$/m.exec(ini)?.[1];
    expect(esp.ok && platform(esp.boards[0]?.files["platformio.ini"] ?? "")).toBe(platform(espPack));
    expect(st.ok && platform(st.boards[0]?.files["platformio.ini"] ?? "")).toBe(platform(stPack));
    for (const flag of ["-DSERIAL_UART_INSTANCE=2", "-DPIN_SERIAL_TX=PA_2_ALT1", "-DPIN_SERIAL_RX=PA_3_ALT1"]) expect(stPack).toContain(flag);
  });
});
