// V8 · Universidad: hoja de datos en 3D. El descenso de la ESP32-S3 DevKitC, de la placa al die (cinco
// capas), y los pines: las funciones de cada uno, su papel de strapping y sus peligros.
import type { Guion } from "../lib.ts";

// the layers' own titles (locales/*/chip.json, chip.layers), shortened for a caption
const CAPAS: readonly { readonly es: string; readonly en: string }[] = [
  { es: "Capa 1, la placa: puertos USB, botones, un regulador y dos filas de pines alrededor de un módulo.", en: "Layer 1, the board: USB ports, buttons, a regulator and two rows of pins around one module." },
  { es: "Capa 2, el módulo: el chip, su flash y su PSRAM, un cristal y la antena, bajo una tapa metálica.", en: "Layer 2, the module: the chip, its flash and PSRAM, a crystal and the antenna, under a metal can." },
  { es: "Capa 3, bajo la tapa: el encapsulado del ESP32‑S3 junto a su memoria y el cristal de 40 MHz.", en: "Layer 3, under the can: the ESP32‑S3 package next to its memory and the 40 MHz crystal." },
  { es: "Capa 4, el encapsulado: un QFN de 7 × 7 mm; cada pin de la regleta termina en uno de sus 56 pads.", en: "Layer 4, the package: a 7 × 7 mm QFN; every header pin ends at one of its 56 pads." },
  { es: "Capa 5, el die: el silicio, en 32 bloques por familia. Los que usaron tus laboratorios son más altos.", en: "Layer 5, the die: the silicon, as 32 blocks by family. The ones your labs used stand taller." },
];

const guion: Guion = {
  id: "v8-universidad-hoja-de-datos",
  titulo: { es: "Universidad: hoja de datos en 3D", en: "University: the datasheet in 3D" },
  seccion: "universidad",
  inicio: "/datasheet",
  portada: 30,
  async grabar(s) {
    const p = s.page;
    await s.empezar();
    await s.contar("La hoja de datos explica por dentro el microcontrolador de tu placa: aquí, la ESP32‑S3.", "The datasheet explains your board's microcontroller from the inside: here, the ESP32‑S3.", 3600);
    const capa = p.getByText(/Capa 1 de 5/i).first();
    await s.mostrar(capa, "center");
    const pause = p.getByRole("button", { name: "Pausa" }).first();
    if (await pause.isVisible().catch(() => false)) await pause.click();
    const next = p.getByRole("button", { name: "Capa siguiente" }).first();
    const stage = p.locator("canvas").filter({ visible: true }).first();
    for (let i = 0; i < CAPAS.length; i++) {
      // the caption changes with the click, not after it
      if (i > 0) await s.mover(next);
      s.decir(CAPAS[i]!.es, CAPAS[i]!.en);
      if (i > 0) await s.clic(next, 300);
      else await s.mover(stage);
      await s.esperar(Math.max(3600, (CAPAS[i]!.es.length / 14) * 1000));
    }
    // turn the die a little: it is a 3D model
    const sb = await stage.boundingBox();
    if (sb) await s.arrastrar({ x: sb.x + sb.width * 0.65, y: sb.y + sb.height * 0.55 }, { x: sb.x + sb.width * 0.4, y: sb.y + sb.height * 0.5 });
    await s.esperar(1200);

    // the pins
    s.decir("En «Pines y alimentación» está cada GPIO de la placa.", "In «Pins and power» is every GPIO of the board.");
    await s.mostrar(p.getByRole("link", { name: /^Pines y alimentación/ }).first(), "center");
    await s.clic(p.getByRole("link", { name: /^Pines y alimentación/ }).first(), 1800);
    const pin = (n: number) => p.getByRole("button", { name: String(n), exact: true }).first();
    await s.clic(pin(0), 1200);
    await s.contar("Al elegir un pin aparecen sus funciones, su papel de strapping y sus peligros.", "Choosing a pin shows its functions, its strapping role and its dangers.", 3600);
    await s.clic(pin(8), 1200);
    await s.contar("El GPIO 8 es el SDA del I²C en los laboratorios: la barra marca los pines que ya usaron.", "GPIO 8 is the I²C SDA in the labs: the bar marks the pins they have used.", 3800);
    const adc = p.getByRole("button", { name: "ADC", exact: true }).first();
    await s.mostrar(adc, "center");
    await s.clic(adc, 1400);
    await s.contar("Y se filtran por función: aquí, los que pueden leer voltajes con el ADC.", "And they filter by function: here, the ones that can read voltages with the ADC.", 3600);
  },
};
export default guion;
