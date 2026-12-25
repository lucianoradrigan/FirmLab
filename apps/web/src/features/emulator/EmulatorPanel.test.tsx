import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { initI18n } from "@/i18n/i18n";
import { EmulatorPanel } from "./EmulatorPanel";
import { MemoryRouter } from "react-router";

// The runner is faked at the network: fetch for its HTTP routes, a WebSocket that plays a session.

const healthy = { ok: true, docker: "29.1.3", images: { "firmlab/runner:dev": true } };
const source = {
  board: "esp32-s3-devkitc1",
  id: "02-led",
  title: "First circuit",
  format: "bin",
  files: { "main.cpp": "void setup() {}\nvoid loop() {}\n" },
};
const build = (ok: boolean) => ({
  id: "0123456789abcdef",
  board: "esp32-s3-devkitc1",
  lab: "02-led",
  format: "bin",
  ok,
  timedOut: false,
  ms: 5100,
  log: ok ? "[SUCCESS]" : "src/main.cpp:2:15: error: expected ';' before '}' token",
  diagnostics: ok
    ? []
    : [{ file: "main.cpp", line: 2, column: 15, severity: "error", message: "expected ';' before '}' token" }],
  firmware: ok ? "api/build/0123456789abcdef/firmware" : null,
});

function fakeFetch(routes: Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const key = Object.keys(routes).find((path) => url.endsWith(path));
      if (key === undefined) return new Response("Bad gateway", { status: 502 });
      return new Response(JSON.stringify(routes[key]), { status: 200 });
    }),
  );
}

/** A WebSocket whose server answers a load with a short 02-led session. */
class FakeSocket {
  static sent: string[] = [];
  /** Etapa 27.4: what the device server adds to the session (a display frame, SPI frames). */
  static extra: unknown[] = [];
  readyState = 0;
  #listeners = new Map<string, ((event: { data: unknown }) => void)[]>();
  readonly url: string;
  constructor(url: string) {
    this.url = url;
    queueMicrotask(() => {
      this.readyState = 1;
      this.#emit("open", undefined);
    });
  }
  addEventListener(type: string, listener: (event: { data: unknown }) => void) {
    this.#listeners.set(type, [...(this.#listeners.get(type) ?? []), listener]);
  }
  send(data: string) {
    FakeSocket.sent.push(data);
    const message = JSON.parse(data) as { type: string };
    if (message.type !== "load") return;
    const peripherals = { gpio: "ok", ledc: "ok", wifi: "missing" };
    for (const reply of [
      { v: 1, type: "ready", engine: "qemu-esp32s3-edu", peripherals },
      { v: 1, type: "serial", data: "[  1932][I][main.cpp:163] setup(): LED on GPI", at: 1 },
      { v: 1, type: "serial", data: "O 4 ready.\n", at: 2 },
      { v: 1, type: "pin", pin: "4", state: { kind: "pwm", hz: 5000, duty: 0.5 }, at: 3 },
      ...FakeSocket.extra,
    ])
      queueMicrotask(() => this.#emit("message", { data: JSON.stringify(reply) }));
  }
  close() {
    this.readyState = 3;
  }
  #emit(type: string, event: { data: unknown } | undefined) {
    for (const listener of this.#listeners.get(type) ?? []) listener(event ?? { data: undefined });
  }
}

function renderPanel(lab = "02-led") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <EmulatorPanel board="esp32-s3-devkitc1" lab={lab} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeAll(async () => {
  await initI18n();
});

beforeEach(() => {
  vi.unstubAllGlobals();
  FakeSocket.sent = [];
  FakeSocket.extra = [];
});

describe("EmulatorPanel", () => {
  it("in a browser without JSPI (Safari) shows the Pi's code to read and edit, and says where it runs", async () => {
    fakeFetch({
      "/RPI-22.json": {
        env: "RPI-22",
        about: "",
        files: [{ path: "RPI-22/main.py", role: "lab", group: "lab", lines: 1, text: "print('hi')\n" }],
      },
    });
    // jsdom's WebAssembly, as Safari's: no Suspending, no promising.
    vi.stubGlobal("WebAssembly", { ...WebAssembly, Suspending: undefined, promising: undefined });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <EmulatorPanel board="raspberry-pi-5" lab="RPI-22" />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const editor = await screen.findByRole("textbox", { name: "Code of main.py" });
    expect(screen.getByText(/The Raspberry Pi simulation needs Chrome, Edge or Firefox/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Run" }).hasAttribute("disabled")).toBe(true);
    // No "run it here" line under a notice that says it cannot.
    expect(screen.queryByText(/runs right here/)).toBeNull();
    await userEvent.type(editor, "#");
    expect((editor as HTMLTextAreaElement).value).toContain("#");
  });

  it("says how to get the runner when it does not answer: the profile, or the course server", async () => {
    fakeFetch({});
    renderPanel();
    expect(await screen.findByText("The runner that compiles and emulates is not running.")).toBeTruthy();
    expect(screen.getByText("firmlab install --profile standard")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Settings" }).getAttribute("href")).toBe("/settings");
  });

  it("points at the line the compiler rejected", async () => {
    fakeFetch({ "/runner/health": healthy, "/build/labs/esp32-s3-devkitc1/02-led": source, "/build": build(false) });
    renderPanel();
    const editor = await screen.findByRole("textbox", { name: "Code of main.cpp" });
    await userEvent.click(screen.getByRole("button", { name: "Compile and run" }));
    expect(await screen.findByText("It did not compile: 1 problem in your code.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Go to main.cpp line 2" }));
    await vi.waitFor(() => expect(document.activeElement).toBe(editor));
    const area = editor as HTMLTextAreaElement;
    expect(area.value.slice(area.selectionStart, area.selectionEnd)).toBe("void loop() {}");
  });

  it("compiles, runs and shows the serial output and the pins", async () => {
    fakeFetch({ "/runner/health": healthy, "/build/labs/esp32-s3-devkitc1/02-led": source, "/build": build(true) });
    vi.stubGlobal("WebSocket", FakeSocket);
    renderPanel();
    await screen.findByRole("textbox", { name: "Code of main.cpp" });
    await userEvent.click(screen.getByRole("button", { name: "Compile and run" }));
    expect(await screen.findByText("Running in QEMU ESP32-S3.")).toBeTruthy();
    // The two chunks become one line, coloured as an Arduino info log.
    expect(await screen.findByText(/\[I\]\[main.cpp:163\] setup\(\): LED on GPIO 4 ready\.$/)).toBeTruthy();
    expect(await screen.findByText("PWM 5000 Hz · 50 %")).toBeTruthy();
    expect(screen.getByText("GPIO 4")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Download firmware (.bin)" }).getAttribute("href")).toBe(
      "/api/build/0123456789abcdef/firmware",
    );

    const load = JSON.parse(FakeSocket.sent[0] ?? "{}") as Record<string, unknown>;
    expect(load).toEqual({
      v: 1,
      type: "load",
      board: "esp32-s3-devkitc1",
      format: "bin",
      url: "api/build/0123456789abcdef/firmware",
      features: ["caps", "uart"],
    });
    await userEvent.type(screen.getByRole("textbox", { name: /command/i }), "level 30{Enter}");
    expect(FakeSocket.sent).toContain(JSON.stringify({ v: 1, type: "serial", data: "level 30\n" }));
    await userEvent.click(screen.getByRole("button", { name: "Hold BOOT (GPIO 0)" }));
    expect(FakeSocket.sent).toContain(JSON.stringify({ v: 1, type: "input", pin: "0", value: 0 }));
  });

  it("runs a sensor lab's whole firmware in QEMU when the runner has its images (Etapa 27)", async () => {
    const bundle = {
      env: "BLK-bme688",
      about: "",
      files: [
        { path: "bme688/example/main.c", role: "lab", group: "", lines: 1, text: "void app_main(void) {}\n" },
        { path: "bme688/bme688.c", role: "lab", group: "", lines: 1, text: "int x;\n" },
      ],
    };
    const calls: { url: string; body: unknown }[] = [];
    const routes: Record<string, unknown> = {
      "/runner/health": { ...healthy, wasm: true },
      "BLK-bme688.json": bundle,
      "/build": { ...build(true), lab: "SEN-02" },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
        const key = Object.keys(routes).find((path) => url.endsWith(path));
        return key === undefined ? new Response("Bad gateway", { status: 502 }) : new Response(JSON.stringify(routes[key]), { status: 200 });
      }),
    );
    vi.stubGlobal("WebSocket", FakeSocket);
    renderPanel("SEN-02");
    const qemu = await screen.findByRole("button", { name: "QEMU (whole firmware)" });
    // C2.10: a sensor lab reads no voltage: no potentiometer that would do nothing.
    expect(screen.queryByText(/Potentiometer on/)).toBeNull();
    await userEvent.click(qemu);
    expect(screen.getByText("Runs the whole firmware in QEMU, with the ESP32-S3 emulated")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Compile and run" }));
    expect(await screen.findByText("Running in QEMU ESP32-S3.")).toBeTruthy();
    const posted = calls.find((c) => c.url.endsWith("/build"));
    expect(posted?.body).toMatchObject({ board: "esp32-s3-devkitc1", lab: "SEN-02", format: "bin" });
    expect(Object.keys((posted?.body as { files: object }).files).sort()).toEqual(["bme688.c", "main.c"]);
    // The sensor goes on the bus before the firmware boots, as in WebAssembly.
    expect(FakeSocket.sent.some((m) => (JSON.parse(m) as { type: string; model?: string }).model === "bme688")).toBe(true);
  });

  it("draws the emulated display on a canvas and puts a virtual card on the RC522 (Etapa 27.4)", async () => {
    fakeFetch({ "/runner/health": healthy, "/build/labs/esp32-s3-devkitc1/rfid-lab-r3": source, "/build": build(true) });
    vi.stubGlobal("WebSocket", FakeSocket);
    // A 2 × 1 red-and-white corner of a 320 × 170 display, then one RC522 frame.
    const rgb565 = btoa(String.fromCharCode(0xf8, 0x00, 0xff, 0xff));
    FakeSocket.extra = [
      { v: 1, type: "display", id: "st7789", width: 320, height: 170, x: 0, y: 0, w: 2, h: 1, rgb565 },
      { v: 1, type: "device", id: "st7789", state: { on: true, sleeping: false, inverted: true } },
      { v: 1, type: "spi-log", entries: [{ at: 2.5, host: 3, cs: 15, id: "rc522", count: 2, out: [0xee, 0], in: [0, 0x92] }] },
    ];
    const putImageData = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ putImageData } as unknown as CanvasRenderingContext2D);
    vi.stubGlobal("ImageData", function ImageData(this: { data: Uint8ClampedArray }, data: Uint8ClampedArray) {
      this.data = data;
    });
    renderPanel("rfid-lab-r3");
    await screen.findByRole("textbox", { name: "Code of main.cpp" });
    // An RFID lab shows its card tray from the start.
    expect(screen.getByRole("group", { name: "Card on the RC522 reader" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Compile and run" }));
    const canvas = await screen.findByRole("img", { name: "ST7789 display, 320×170" });
    expect(canvas.getAttribute("width")).toBe("320");
    await vi.waitFor(() => expect(putImageData).toHaveBeenCalled());
    const image = putImageData.mock.calls.at(-1)?.[0] as { data: Uint8ClampedArray };
    expect(Array.from(image.data.slice(0, 8))).toEqual([255, 0, 0, 255, 255, 255, 255, 255]);
    expect(screen.getByText(/SPI3 · rc522 · 2 B · ↑ ee 00 · ↓ 00 92/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Tarjeta A" }));
    expect(FakeSocket.sent).toContain(JSON.stringify({ v: 1, type: "device-input", id: "rc522", values: { card: 0 } }));
    expect(screen.getByText("Tarjeta A is on the reader (UID F0 1A 27 01, invented).")).toBeTruthy();
  });
});
