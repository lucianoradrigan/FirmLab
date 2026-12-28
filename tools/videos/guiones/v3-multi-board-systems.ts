// V3 · Multi-board systems: the «Sensor node and gateway over MQTT» project (an ESP32-S3 and a
// Raspberry Pi 5 over Wi-Fi · MQTT). Sensors added and wired by FirmLab, the checks, the schematic and
// its KiCad export, the 3D assembly, the increments and one board running; then the «Sensor network»
// project, whose IoT network is simulated in the browser with a link that loses messages.
import type { Guion } from "../lib.ts";

const guion: Guion = {
  id: "v3-multi-board-systems",
  titulo: { es: "Universidad: sistemas de varias placas", en: "University: multi-board systems" },
  seccion: "universidad",
  inicio: "/lessons/guided?board=esp32-s3-devkitc1",
  portada: 50,
  async grabar(s) {
    const p = s.page;
    const several = p.getByRole("heading", { name: "Several boards" }).first();
    await several.evaluate((e) => e.scrollIntoView({ block: "start" }));
    await p.waitForTimeout(800);

    await s.empezar();
    await s.voz(
      "Real systems use more than one board. These labs join a microcontroller with a Linux microprocessor.",
      "Los sistemas reales usan más de una placa. Estos labs unen un microcontrolador con un microprocesador con Linux.",
    );
    await s.esperar(1500);
    await s.clic(p.getByRole("button", { name: "Start this lab" }).first(), 0);
    // the project opens where the list was scrolled (its increments) and scrolls itself once it has
    // loaded: back to its top, off camera, until it stays there
    s.pausar();
    await p.waitForURL(/\/lessons\/projects\//);
    await p.getByRole("heading", { name: "Increments" }).first().waitFor();
    for (let i = 0; i < 20; i++) {
      await p.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await p.waitForTimeout(500);
      if ((await p.evaluate(() => window.scrollY)) === 0) {
        await p.waitForTimeout(1000);
        if ((await p.evaluate(() => window.scrollY)) === 0) break;
      }
    }
    s.seguir();
    await s.esperar(2500);
    await s.esperarVoz();
    await s.mostrar(p.getByRole("heading", { name: "Boards", exact: true }).first(), "start");
    await s.hablar(
      "Here, an ESP32‑S3 sensor node talks to a Raspberry Pi 5 gateway over Wi‑Fi and MQTT.",
      "Aquí, un nodo sensor con una ESP32‑S3 habla con una Raspberry Pi 5 como gateway, por Wi‑Fi y MQTT.",
    );

    // parts: FirmLab wires each one to a bus or a free pin
    const parts = p.getByRole("heading", { name: "Parts" }).first();
    await s.mostrar(parts, "start");
    const select = p.locator("select").filter({ has: p.locator("option", { hasText: "4×4 matrix keypad" }) }).first();
    const add = p.getByRole("button", { name: "Add and connect" }).first();
    const agregar = async (label: RegExp) => {
      const value = await select.evaluate((e: HTMLSelectElement, src) => {
        const re = new RegExp(src);
        return [...e.options].find((o) => re.test(o.textContent ?? ""))?.value ?? "";
      }, label.source);
      // the pointer goes to the list, but no click: full Chromium would open its native menu
      // high on the page: the tutor's button floats over the bottom right corner
      await s.mostrar(select, "center");
      await s.mover(select);
      await s.esperar(400);
      await select.selectOption(value);
      await s.esperar(500);
      await s.clic(add, 1200);
    };
    await s.voz("Add a BME688 to the node: FirmLab puts it on the I²C bus, with its address and pull‑ups.", "Agregamos un BME688 al nodo: FirmLab lo pone en el bus I²C, con su dirección y sus pull‑ups.");
    await agregar(/^BME688/);
    await s.esperarVoz();
    await s.voz("And an ST7789 display on SPI. Every pin choice explains itself, and you can change it.", "Y una pantalla ST7789 por SPI. Cada pin elegido explica por qué, y lo puedes cambiar.");
    await agregar(/ST7789/);
    await s.esperarVoz();
    await s.mostrar(p.getByRole("heading", { name: "Checks" }).first(), "start");
    await s.hablar("The checks catch wiring mistakes: voltage levels, address clashes, pins the chip can't use.", "Las comprobaciones encuentran errores de cableado: niveles de voltaje, direcciones repetidas, pines que el chip no puede usar.");

    // schematic, KiCad, 3D
    await s.mostrar(p.getByRole("heading", { name: "Project views" }).first(), "start");
    await s.clic(p.getByRole("tab", { name: "Schematic" }).first(), 1200);
    await s.voz("The schematic draws itself from the same project, and exports to KiCad as a netlist or a schematic sheet.", "El esquemático se dibuja solo desde el mismo proyecto y se exporta a KiCad como netlist o como hoja de esquemático.");
    await s.esperar(2500);
    await s.clic(p.getByRole("button", { name: ".kicad_sch" }).first(), 1500);
    await s.esperarVoz();
    await s.clic(p.getByRole("tab", { name: "3D" }).first(), 1500);
    const sync = p.getByRole("button", { name: /Show the 3D assembly anyway/ }).first();
    if (await sync.count()) await s.clic(sync, 2000);
    await s.voz("The 3D view shows the assembly with the same wires.", "La vista 3D muestra el montaje con los mismos cables.");
    const view = p.locator("canvas").last();
    const vb = await view.boundingBox();
    if (vb) await s.arrastrar({ x: vb.x + vb.width * 0.7, y: vb.y + vb.height * 0.6 }, { x: vb.x + vb.width * 0.45, y: vb.y + vb.height * 0.6 });
    await s.esperarVoz();
    await s.esperar(800);

    // increments and the simulation
    await s.mostrar(p.getByRole("heading", { name: "Increments" }).first(), "start");
    await s.hablar(
      "The project is built in increments, each one working before the next: a broker on the Pi, the node says hello, telemetry, storage, commands back.",
      "El proyecto se construye por incrementos, cada uno funcionando antes del siguiente: un broker en la Pi, el nodo saluda, telemetría, almacenamiento, comandos de vuelta.",
    );
    const sim = p.getByRole("button", { name: "Simulate", exact: true }).first();
    await s.mostrar(sim, "center");
    await s.voz("Simulate runs a board's own program, right on this page.", "«Simular» corre el programa de una placa, en esta misma página.");
    await s.clic(sim, 700);
    // Python loads the first time: not in the video
    s.pausar();
    await p.getByText("Running", { exact: true }).first().waitFor({ timeout: 90000 });
    s.seguir();
    await s.esperarVoz();
    await s.voz("You can pause it, slow it down, or go back to see what happened.", "Puedes pausarlo, hacerlo más lento o volver atrás para ver qué pasó.");
    await s.clic(p.getByRole("button", { name: "Pause", exact: true }).first(), 700);
    await s.mover(p.getByRole("slider", { name: "Go back" }).first());
    await s.esperarVoz();
    // the network: another guided project, two nodes and a gateway through a broker
    s.pausar();
    await p.goto(s.url("/lessons/guided?board=esp32-s3-devkitc1"), { waitUntil: "networkidle" });
    // by its title: the project already started says «Continue» and is not counted among the buttons
    const card = p.locator("*").filter({ has: p.getByRole("heading", { name: "Sensor network", exact: true }) }).filter({ has: p.getByRole("button", { name: "Start this lab" }) }).last();
    await card.getByRole("button", { name: "Start this lab" }).first().click();
    await p.waitForURL(/\/lessons\/projects\//);
    const start = p.getByRole("button", { name: "Start", exact: true }).first();
    await start.waitFor();
    await p.getByText("Link 2: nodo-2 → gateway (MQTT)").first().waitFor();
    await p.waitForTimeout(2500);
    await start.evaluate((e) => e.scrollIntoView({ block: "center" }));
    await p.waitForTimeout(800);
    s.seguir();
    await s.voz(
      "The network can be simulated too. Two sensor nodes publish to a gateway through an MQTT broker, all in the browser.",
      "La red también se simula. Dos nodos sensores publican hacia un gateway a través de un broker MQTT, todo en el navegador.",
    );
    await s.clic(start, 1500);
    await s.esperarVoz();
    const loss = p.getByRole("slider", { name: /^Loss/ }).first();
    await s.mostrar(loss, "center");
    await s.voz(
      "Make a link lose messages, and see what quality of service one does: it sends them again.",
      "Haz que un enlace pierda mensajes y mira lo que hace la calidad de servicio uno: los envía otra vez.",
    );
    const lb = (await loss.boundingBox())!;
    await s.arrastrar({ x: lb.x + 8, y: lb.y + lb.height / 2 }, { x: lb.x + lb.width * 0.5, y: lb.y + lb.height / 2 });
    await s.esperarVoz();
    const registro = p.getByText("Message log").first();
    await s.mostrar(registro, "start");
    await s.esperar(3500);
    await s.hablar("Download the project as a file to hand in, share, or keep under version control.", "Descarga el proyecto como archivo para entregarlo, compartirlo o guardarlo en control de versiones.");
    await s.esperar(600);
  },
};
export default guion;
