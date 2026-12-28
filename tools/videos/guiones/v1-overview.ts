// V1 · Overview (about two minutes): FirmLab's University labs. The two ways to work (guided labs and
// multi-board projects), the catalogue, one lab from its wiring to an in-browser run, a system lab
// with a motor that is braked while it runs, a KiCad tutorial step, the batteries and power blocks,
// and the projects.
import type { Guion } from "../lib.ts";

const guion: Guion = {
  id: "v1-overview",
  titulo: { es: "FirmLab: los labs de Universidad", en: "FirmLab: the University labs" },
  seccion: "universidad",
  inicio: "/lessons",
  portada: 91,
  async grabar(s) {
    const p = s.page;
    await s.empezar();
    await s.hablar(
      "FirmLab is an open‑source lab for embedded firmware. Its University labs put real boards in the browser: simulated, emulated, and ready for the hardware.",
      "FirmLab es un laboratorio open source de firmware embebido. Sus labs de Universidad ponen placas reales en el navegador: simuladas, emuladas y listas para el hardware.",
    );
    await s.voz(
      "There are two ways to work: guided labs, one board at a time, and projects that join several boards.",
      "Hay dos formas de trabajar: labs guiados, una placa a la vez, y proyectos que unen varias placas.",
    );
    await s.mover(p.getByRole("link", { name: /^Guided/ }).first());
    await s.esperar(1800);
    await s.mover(p.getByRole("link", { name: /^Projects/ }).first());
    await s.esperarVoz();

    // the catalogue
    await s.clic(p.getByRole("link", { name: /^Guided/ }).first(), 1500);
    await s.voz(
      "More than a hundred guided labs: displays, sensors, Wi‑Fi, Bluetooth, IoT, sound, motors and power, on ESP32‑S3, STM32, Arduino and Raspberry Pi boards.",
      "Más de cien labs guiados: pantallas, sensores, Wi‑Fi, Bluetooth, IoT, sonido, motores y potencia, en placas ESP32‑S3, STM32, Arduino y Raspberry Pi.",
    );
    await s.mostrar(p.getByRole("heading", { name: "Sensors", exact: true }).first(), "start");
    await s.esperar(1500);
    await s.bajar(450, 1800);
    await s.esperarVoz();
    await s.mostrar(p.getByRole("heading", { name: "Sensors", exact: true }).first(), "start");
    await s.clic(p.getByRole("link", { name: /^SEN-02/ }).first(), 1800);

    // one lab
    await s.hablar(
      "Each lab has a clear goal. This one reads a BME688 environmental sensor over I²C, with a driver written from its datasheet.",
      "Cada lab tiene un objetivo claro. Este lee un sensor ambiental BME688 por I²C, con un driver escrito a partir de su hoja de datos.",
    );
    await s.voz(
      "The wiring comes with its pin map and a schematic you can export to KiCad, ready for a real board.",
      "El cableado viene con su mapa de pines y un esquemático que se exporta a KiCad, listo para una placa real.",
    );
    await s.mostrar(p.getByRole("heading", { name: "Connection" }).first(), "start");
    await s.esperarVoz();
    await s.mostrar(p.getByRole("heading", { name: "Steps" }).first(), "start");
    await s.voz(
      "Steps guide the work and check themselves. When you're stuck, the local AI tutor gives a hint, not the answer.",
      "Los pasos guían el trabajo y se comprueban solos. Si te trabas, el tutor de IA local da una pista, no la respuesta.",
    );
    await s.esperar(1500);
    await s.mover(p.getByRole("button", { name: "Ask PhD Radrigan for a hint" }).first());
    await s.esperarVoz();

    // run it
    const run = p.getByRole("button", { name: "Run", exact: true }).first();
    await s.mostrar(p.getByRole("heading", { name: /^Preview: what you should see/ }).first(), "start");
    await s.voz(
      "Then run it: the driver right here in the browser, or the whole ESP‑IDF firmware in QEMU.",
      "Después lo corres: el driver aquí mismo en el navegador, o el firmware ESP‑IDF completo en QEMU.",
    );
    await s.clic(run, 600);
    await p.getByText("Running in WebAssembly.").first().waitFor({ timeout: 30000 });
    await s.mostrar(p.getByText(/^Console · WebAssembly/).first(), "center");
    await s.esperarVoz();
    await s.hablar(
      "The sensor is modelled at register level, so the console prints what the real chip would.",
      "El sensor está modelado a nivel de registros, así que la consola muestra lo que daría el chip real.",
    );
    await s.clic(p.getByRole("button", { name: "Stop", exact: true }).first(), 600);

    // a system lab: the Uno's real program closes the loop on a motor model, and we brake it
    s.pausar();
    await p.goto(s.url("/lessons/SYS-02?board=arduino-uno-r3"), { waitUntil: "networkidle" });
    const compile = p.getByRole("button", { name: /^Compile and run/ }).first();
    await compile.scrollIntoViewIfNeeded();
    await compile.click();
    await p.getByText("Running in avr8js.").first().waitFor({ timeout: 240000 });
    const freno = p.getByRole("slider", { name: /^Brake on the shaft/ }).first();
    await p.waitForTimeout(6000);
    // the slider near the top, so the speed curve is in view too
    await freno.evaluate((e) => window.scrollBy({ top: e.getBoundingClientRect().top - 110, behavior: "instant" }));
    await p.waitForTimeout(800);
    s.seguir();
    await s.voz(
      "System labs close the loop. Here an Arduino's compiled program holds the speed of a simulated motor.",
      "Los labs de sistemas cierran el lazo. Aquí el programa compilado de un Arduino mantiene la velocidad de un motor simulado.",
    );
    await s.esperarVoz();
    await s.voz("Brake the shaft, and watch the controller recover.", "Frena el eje y mira cómo se recupera el control.");
    const fb = (await freno.boundingBox())!;
    await s.arrastrar({ x: fb.x + 8, y: fb.y + fb.height / 2 }, { x: fb.x + fb.width * 0.4, y: fb.y + fb.height / 2 });
    await s.esperarVoz();
    await s.esperar(4000);

    // PCB: a tutorial step drawn by KiCad itself, then the power blocks
    s.pausar();
    await p.goto(s.url("/pcb/tutorials/guided-kicad-mini-tutorial-a-hierarchical-sensor-node-schematic?step=4"), { waitUntil: "networkidle" });
    await p.waitForTimeout(1000);
    s.seguir();
    await s.voz(
      "Then design your own board: sixteen KiCad tutorials, with KiCad's own drawings, what you must see, and the usual mistake.",
      "Después diseñas tu propia placa: dieciséis tutoriales de KiCad, con dibujos del propio KiCad, lo que debes ver y el error típico.",
    );
    await s.esperar(2200);
    await s.bajar(330, 1500);
    await s.esperarVoz();
    s.pausar();
    await p.goto(s.url("/circuits/power/fast"), { waitUntil: "networkidle" });
    await p.waitForTimeout(1000);
    s.seguir();
    await s.voz(
      "Battery and power circuits come with their calculations and curves. They are design and simulation only, not yet tested on hardware.",
      "Los circuitos de batería y potencia traen su cálculo y sus curvas. Son solo diseño y simulación, todavía sin probar en hardware.",
    );
    await s.esperar(2500);
    await s.mostrar(p.getByRole("heading", { name: "Try it", exact: true }).first(), "start");
    await s.esperarVoz();

    // projects
    await p.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
    await s.esperar(900);
    await s.clic(p.getByRole("link", { name: "Labs", exact: true }).first(), 1200);
    await s.voz(
      "Projects join several boards: FirmLab wires them, checks the wiring, and draws the schematic.",
      "Los proyectos unen varias placas: FirmLab las cablea, revisa el cableado y dibuja el esquemático.",
    );
    await s.clic(p.getByRole("link", { name: /^Projects/ }).first(), 1500);
    await s.mostrar(p.getByRole("heading", { name: "Several boards" }).first(), "start");
    await s.esperar(1500);
    await s.mover(p.getByRole("button", { name: "Start this lab" }).first());
    await s.esperarVoz();
    await s.hablar(
      "It all runs on a laptop or the course server, offline. The next videos go deeper: drivers and debugging, multi‑board systems, and STM32 and Raspberry Pi.",
      "Todo corre en un portátil o en el servidor del curso, sin internet. Los próximos videos profundizan: drivers y depuración, sistemas de varias placas, y STM32 y Raspberry Pi.",
    );
    await s.esperar(800);
  },
};
export default guion;
