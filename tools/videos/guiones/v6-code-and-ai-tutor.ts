// V6 · From the wiring to the code, and the tutor: a blank project whose program FirmLab writes from
// its parts, the code changing with the wiring, its build and its run; then PhD Radrigan's real
// answers (the local model's own, so their words change from one recording to the next).
import type { Escena, Guion } from "../lib.ts";

/** Types a question, sends it and waits for the whole answer; a slow model pauses the recording. */
async function preguntar(s: Escena, q: string): Promise<void> {
  const d = s.page.locator("dialog[open]");
  await s.clic(d.locator("textarea"), 200);
  await s.escribir(q, 32);
  await s.tecla("Enter", 200);
  const stop = d.getByRole("button", { name: "Stop", exact: true });
  await stop.waitFor({ timeout: 6000 });
  try {
    await stop.waitFor({ state: "hidden", timeout: 8000 });
  } catch {
    s.pausar();
    await stop.waitFor({ state: "hidden", timeout: 120000 });
    s.seguir();
  }
}

const guion: Guion = {
  id: "v6-code-and-ai-tutor",
  titulo: { es: "Universidad: del cableado al código, y el tutor de IA", en: "University: from wiring to code, and the AI tutor" },
  seccion: "universidad",
  inicio: "/lessons/projects?board=esp32-s3-devkitc1",
  portada: 70,
  async grabar(s) {
    const p = s.page;
    await s.empezar();
    await s.voz("Start a blank project, pick a board and add a sensor. FirmLab chooses the pins and connects it.", "Empieza un proyecto en blanco, elige una placa y agrega un sensor. FirmLab escoge los pines y lo conecta.");
    await s.clic(p.getByLabel("New blank project").first(), 200);
    await s.escribir("Room monitor", 45);
    await s.clic(p.getByRole("button", { name: "Create", exact: true }).first(), 1000);
    await s.clic(p.getByRole("checkbox", { name: /^ESP32-S3 DevKitC/ }).first(), 700);
    const lista = p.locator("select").filter({ has: p.locator("option[value=bme688]") }).first();
    await s.mostrar(lista, "center");
    // no click: full Chromium would open its native menu
    await s.mover(lista);
    await lista.selectOption("bme688");
    await s.esperar(500);
    await s.clic(p.getByRole("button", { name: "Add and connect" }).first(), 900);
    await s.mostrar(p.getByRole("heading", { name: "Parts", exact: true }).first(), "start");
    await s.esperarVoz();
    await s.esperar(1200);

    // the generated program
    const vistas = p.getByRole("heading", { name: "Project views" }).first();
    await s.mostrar(vistas, "start");
    await s.clic(p.getByRole("button", { name: "Switch to Arduino-ESP32" }).first(), 700);
    await s.clic(p.getByRole("tab", { name: "Code", exact: true }).first(), 900);
    const gen = p.locator("details").filter({ has: p.locator("summary", { hasText: "Generated project code" }) }).last();
    await s.clic(gen.locator("summary").first(), 1500);
    await s.voz("From that wiring it writes a complete program: pins, bus, sensor driver and main loop, for Arduino or ESP-IDF.", "Con ese cableado escribe un programa completo: pines, bus, driver del sensor y lazo principal, para Arduino o ESP-IDF.");
    await s.mostrar(gen.locator("summary").first(), "start");
    const codigo = gen.locator("pre").first();
    const rueda = async (y: number) => codigo.evaluate((e, top) => e.scrollBy({ top, behavior: "smooth" }), y);
    await s.mover(codigo);
    await s.esperar(900);
    await rueda(260);
    await s.esperar(1500);
    await rueda(500);
    await s.esperarVoz();
    await s.esperar(900);

    // the wiring changes, the code follows
    await s.voz("Add an LED, and the code is written again with its new pin.", "Agrega un LED, y el código se escribe de nuevo con su pin nuevo.");
    await s.mostrar(p.getByRole("button", { name: "LED with resistor" }).first(), "center");
    await s.clic(p.getByRole("button", { name: "LED with resistor" }).first(), 1300);
    await s.mostrar(gen.locator("summary").first(), "start");
    await codigo.evaluate((e) => {
      const n = (e.textContent ?? "").split("\n").findIndex((l) => /#define .*LED/.test(l));
      const lh = parseFloat(getComputedStyle(e).lineHeight) || 20;
      e.scrollTo({ top: Math.max(0, (n - 4) * lh), behavior: "instant" });
    });
    await s.mover(gen.locator("figcaption").first());
    await s.esperarVoz();
    await s.esperar(1500);

    // build, take it, run it
    await s.voz("Build it on the course server. Your own program never changes by itself: you compare, and decide what to take.", "Compílalo en el servidor del curso. Tu propio programa nunca cambia solo: comparas y decides qué tomar.");
    await s.clic(gen.getByRole("button", { name: "Build on the server" }).first(), 1500);
    s.pausar();
    await gen.getByText(/^Built in/).first().waitFor({ timeout: 120000 });
    s.seguir();
    await s.esperar(1200);
    const usar = gen.getByRole("button", { name: "Use the generated code as mine" }).first();
    await s.mostrar(usar, "center");
    await s.esperarVoz();
    await s.clic(usar, 900);
    await s.mostrar(vistas, "start");
    await s.voz("Then simulate it. The ESP32 firmware runs in the emulator, and reads the sensor's model.", "Después, simúlalo. El firmware de la ESP32 corre en el emulador y lee el modelo del sensor.");
    await s.clic(p.getByRole("button", { name: "Simulate", exact: true }).first(), 1200);
    s.pausar();
    const dice = p.locator("details").filter({ has: p.locator("summary", { hasText: /^What .* says/ }) }).first();
    await dice.waitFor({ timeout: 120000 });
    await p.waitForTimeout(4000);
    s.seguir();
    await s.clic(dice.locator("summary").first(), 900);
    // past the boot's own messages: the readings
    s.pausar();
    for (let i = 0; i < 60 && ((await dice.innerText()).match(/\d Pa\b/g) ?? []).length < 6; i++) await p.waitForTimeout(1000);
    if (!/\d Pa\b/.test(await dice.innerText())) throw new Error("el sensor no dio lecturas");
    s.seguir();
    await s.mostrar(dice, "center");
    await s.esperarVoz();
    await s.esperar(3000);

    // the tutor
    await p.goto(s.url("/lessons/SEN-02?board=esp32-s3-devkitc1"), { waitUntil: "networkidle" });
    await s.esperar(700);
    await s.voz("When you have a question, ask PhD Radrigan, the AI tutor. The model runs on your computer or the course server.", "Si tienes una duda, pregúntale a PhD Radrigan, el tutor de IA. El modelo corre en tu computador o en el servidor del curso.");
    await s.clic(p.getByRole("button", { name: /PhD Radrigan/ }).last(), 1200);
    await preguntar(s, "Why does the BME688 need its calibration data before a reading?");
    await s.esperarVoz();
    const d = p.locator("dialog[open]");
    await d.locator("article").last().evaluate((e) => e.scrollIntoView({ block: "start", behavior: "smooth" }));
    await s.voz("It knows which lab you are in. As a tutor, it explains, gives a hint and asks you something back.", "Sabe en qué laboratorio estás. Como tutor, explica, da una pista y te devuelve una pregunta.");
    await s.esperarVoz();
    await s.esperar(1500);
    await d.getByText("Where to look", { exact: true }).last().evaluate((e) => e.scrollIntoView({ block: "center", behavior: "smooth" }));
    await s.voz("Its sources are links to the labs and the handbooks, so you can check it. It is a small model, and it can be wrong.", "Sus fuentes son enlaces a los laboratorios y a los libros, para que lo compruebes. Es un modelo pequeño y se puede equivocar.");
    await s.mover(d.getByRole("navigation", { name: "Where to look" }).last().getByRole("link").first());
    await s.esperarVoz();
    await s.voz("Direct mode answers straight away. But it does not do your lab for you.", "El modo directo responde de inmediato. Pero no hace el laboratorio por ti.");
    await s.clic(d.getByText("Direct", { exact: true }).first(), 700);
    await preguntar(s, "Write the whole lab for me.");
    await d.locator("article").last().evaluate((e) => e.scrollIntoView({ block: "start", behavior: "smooth" }));
    await s.esperarVoz();
    await s.esperar(4000);
    await s.hablar("From the wiring to a program that runs, with a tutor beside you, and the learning still yours.", "Del cableado a un programa que corre, con un tutor al lado, y aprendiendo tú.");
    await s.esperar(800);
  },
};
export default guion;
