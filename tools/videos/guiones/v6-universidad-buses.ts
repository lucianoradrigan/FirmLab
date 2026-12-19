// V6 · Universidad: conectar varios sensores. Un proyecto por buses en la ESP32-S3: el BME688 (I²C),
// una pantalla TFT ST7789 (SPI) y el HC-SR04; el esquemático, el 3D de referencia y la exportación
// a KiCad.
import type { Guion } from "../lib.ts";

const guion: Guion = {
  id: "v6-universidad-buses",
  titulo: { es: "Universidad: conectar varios sensores", en: "University: connecting several sensors" },
  seccion: "universidad",
  inicio: "/lessons/projects",
  portada: 40,
  async grabar(s) {
    const p = s.page;
    await s.empezar();
    await s.contar("En Proyectos armas algo propio: una o varias placas y los sensores que quieras.", "In Projects you build something of your own: one or more boards and the sensors you want.", 3400);
    await s.clic(p.getByRole("button", { name: "Crear" }).first(), 1600);
    const name = p.getByRole("textbox", { name: /Nombre del proyecto/ }).or(p.locator('input[value="Mi proyecto de integración"]')).first();
    await s.clic(name, 300);
    await p.keyboard.press("Control+A");
    s.decir("Le ponemos nombre y elegimos la placa: una ESP32‑S3.", "We name it and choose the board: an ESP32‑S3.");
    await s.escribir("Estación con tres buses", 60);
    await s.esperar(600);
    await s.clic(p.getByRole("checkbox", { name: /ESP32-S3 DevKitC/ }).first(), 1200);

    // the parts: each one is wired by FirmLab to a bus or a free pin
    const piezas = p.getByRole("heading", { name: "Piezas" }).first();
    await s.mostrar(piezas, "start");
    // the catalogue's select (each added part has its own «on the board» select too)
    const select = p.locator("select").filter({ has: p.locator("option", { hasText: "Teclado matricial" }) }).first();
    const add = p.getByRole("button", { name: "Agregar y conectar" }).first();
    const agregar = async (label: RegExp) => {
      await s.clic(select, 300);
      const value = await select.evaluate((e: HTMLSelectElement, src) => {
        const re = new RegExp(src);
        return [...e.options].find((o) => re.test(o.textContent ?? ""))?.value ?? "";
      }, label.source);
      await select.selectOption(value);
      await p.keyboard.press("Escape").catch(() => {});
      await s.esperar(500);
      await s.clic(add, 1100);
    };
    s.decir("Agregamos un sensor ambiental BME688: va al bus I²C.", "We add a BME688 environmental sensor: it goes on the I²C bus.");
    await agregar(/^BME688/);
    s.decir("Una pantalla TFT ST7789: va al bus SPI.", "An ST7789 TFT display: it goes on the SPI bus.");
    await agregar(/ST7789/);
    s.decir("Y un HC‑SR04, que usa dos pines libres.", "And an HC‑SR04, which uses two free pins.");
    await agregar(/^HC-SR04/);
    await s.contar("FirmLab conecta cada pieza y explica por qué eligió esos pines.", "FirmLab wires each part and explains why it chose those pins.", 3200);
    await s.mostrar(p.getByRole("heading", { name: "Comprobaciones" }).first(), "start");
    await s.contar("Las comprobaciones revisan el cableado: niveles de 3,3 y 5 V, direcciones y pines.", "The checks review the wiring: 3.3 and 5 V levels, addresses and pins.", 3400);

    // the schematic, the 3D reference and KiCad
    const views = p.getByRole("heading", { name: "Vistas del proyecto" }).first();
    await s.mostrar(views, "start");
    await s.clic(p.getByRole("tab", { name: "Esquemático" }).first(), 1500);
    await s.contar("El esquemático se dibuja solo, con cada bus y sus resistencias de pull‑up.", "The schematic draws itself, with each bus and its pull‑up resistors.", 3400);
    s.decir("Se exporta a KiCad: el esquemático (.kicad_sch) o la netlist.", "It exports to KiCad: the schematic (.kicad_sch) or the netlist.");
    await s.mover(p.getByRole("button", { name: ".kicad_sch" }).first());
    await s.esperar(800);
    await s.clic(p.getByRole("button", { name: ".kicad_sch" }).first(), 1800);
    await s.clic(p.getByRole("tab", { name: "3D" }).first(), 2500);
    // on a machine without a GPU the tab shows the diagram first: ask for the 3D anyway
    const sync = p.getByRole("button", { name: /Ver el montaje en 3D igual/ }).first();
    if (await sync.count()) await s.clic(sync, 2200);
    s.decir("La vista 3D muestra cómo se verá armado, con los mismos cables.", "The 3D view shows how it will look built, with the same wires.");
    const view = p.locator("canvas").last();
    const vb = await view.boundingBox();
    if (vb) await s.arrastrar({ x: vb.x + vb.width * 0.7, y: vb.y + vb.height * 0.6 }, { x: vb.x + vb.width * 0.45, y: vb.y + vb.height * 0.6 });
    await s.esperar(2400);
    await s.clic(p.getByRole("tab", { name: "Código" }).first(), 1200);
    s.decir("Y el código de cada placa: «Insertar el mapa de pines» escribe los pines según el cableado.", "And each board's code: «Insert the pin map» writes the pins as wired.");
    await s.clic(p.getByRole("button", { name: "Insertar el mapa de pines" }).first(), 3600);
  },
};
export default guion;
