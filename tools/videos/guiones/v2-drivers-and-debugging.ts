// V2 · Drivers and debugging: SEN-03, the BMI270 over I²C on an ESP32-S3. The guided steps, the whole
// firmware in QEMU with its I²C transaction log, the soft-reset wait removed (the chip NACKs, as
// measured on hardware), the same code passing with ideal timing, and the lab's kit with a hidden fault.
import type { Escena, Guion } from "../lib.ts";

/** «Compile and run» in QEMU: a build can take a while, the recording pauses while it does. */
async function correr(s: Escena, name: RegExp): Promise<void> {
  const p = s.page;
  await s.clic(p.getByRole("button", { name }).first(), 600);
  const running = p.getByText("Running in QEMU ESP32-S3.").first();
  try {
    await running.waitFor({ timeout: 7000 });
  } catch {
    s.pausar();
    await running.waitFor({ timeout: 240000 });
    s.seguir();
  }
  await s.esperar(2500);
}

const guion: Guion = {
  id: "v2-drivers-and-debugging",
  titulo: { es: "Universidad: drivers y depuración", en: "University: drivers and debugging" },
  seccion: "universidad",
  inicio: "/lessons/SEN-03",
  portada: 103,
  async grabar(s) {
    const p = s.page;
    await s.empezar();
    await s.hablar(
      "Guided labs take you from a datasheet to a working driver. This one brings up the BMI270 inertial sensor over I²C, on an ESP32‑S3.",
      "Los labs guiados van de la hoja de datos a un driver que funciona. Este levanta el sensor inercial BMI270 por I²C, en una ESP32‑S3.",
    );
    await s.voz(
      "Each lab has its wiring, a schematic you can export to KiCad, and steps that check themselves against the emulator's output.",
      "Cada lab trae su cableado, un esquemático exportable a KiCad y pasos que se comprueban solos con la salida del emulador.",
    );
    await s.mostrar(p.getByRole("heading", { name: "Connection" }).first(), "start");
    await s.esperar(2500);
    await s.mostrar(p.getByRole("heading", { name: "Steps" }).first(), "start");
    await s.esperarVoz();

    const qemuTab = p.getByRole("button", { name: /QEMU \(whole firmware\)/ }).first();
    await s.mostrar(qemuTab, "center");
    await s.voz(
      "Besides a fast WebAssembly preview, the lab runs the whole ESP‑IDF firmware in QEMU, against register-level sensor models.",
      "Además de una vista previa rápida en WebAssembly, el lab corre el firmware ESP‑IDF completo en QEMU, contra modelos de los sensores a nivel de registros.",
    );
    await s.clic(qemuTab, 1200);
    await s.esperarVoz();
    await s.voz("It builds with ESP‑IDF on the course server, then boots in the emulator.", "Se compila con ESP‑IDF en el servidor del curso y arranca en el emulador.");
    await correr(s, /^Compile and run/);
    await s.mostrar(p.getByText(/Serial monitor · QEMU/).first(), "start");
    await s.hablar("The driver starts and streams acceleration and rotation, a hundred times a second.", "El driver arranca y entrega aceleración y giro, cien veces por segundo.");
    const log = p.locator("summary").filter({ hasText: "I²C transactions" }).first();
    await s.mostrar(log, "center");
    await s.mover(log);
    await s.hablar(
      "The I²C log decodes every transaction: device, register, acknowledge and data. The timing comes from measurements on real hardware.",
      "El registro I²C decodifica cada transacción: dispositivo, registro, ACK y datos. Los tiempos vienen de mediciones en hardware real.",
    );
    await s.clic(p.getByRole("button", { name: "Stop" }).first(), 800);

    // remove the wait after the soft reset
    await s.mostrar(p.getByRole("button", { name: "bmi270.c", exact: true }), "start");
    await s.clic(p.getByRole("button", { name: "bmi270.c", exact: true }), 900);
    const area = p.locator("textarea").filter({ hasText: "CMD_SOFT_RESET" }).first();
    const at = await area.evaluate((t: HTMLTextAreaElement) => {
      const reset = t.value.indexOf("REG_CMD, CMD_SOFT_RESET)");
      const i = t.value.indexOf("bus->delay_ms(bus->ctx, 2);", reset);
      if (reset < 0 || i < 0) return null;
      const line = t.value.slice(0, i).split("\n").length - 1;
      const lh = parseFloat(getComputedStyle(t).lineHeight) || 20;
      t.scrollTop = Math.max(0, (line - 6) * lh);
      return { i, len: "bus->delay_ms(bus->ctx, 2);".length, y: (line - t.scrollTop / lh) * lh + 14 };
    });
    if (!at) throw new Error("no está la espera tras el reinicio en bmi270.c");
    await s.esperar(600);
    await s.hablar("After a soft reset, the driver waits two milliseconds. Let's see what happens without that wait.", "Tras el reinicio por software, el driver espera dos milisegundos. Veamos qué pasa sin esa espera.");
    const box = (await area.boundingBox())!;
    await s.clic({ x: box.x + 260, y: box.y + at.y }, 300);
    await area.evaluate((t: HTMLTextAreaElement, a) => t.setSelectionRange(a.i, a.i + a.len), at);
    await s.esperar(500);
    await s.escribir("/* no wait */", 70);
    await s.esperar(800);
    await s.voz("Build and run it again.", "Compilamos y corremos de nuevo.");
    await correr(s, /^Compile and run/);
    await s.mostrar(log, "center");
    const nack = p.getByText(/NACK \(no answer\)/).first();
    await s.mover(nack).catch(() => {});
    await s.hablar(
      "Now the sensor doesn't acknowledge its address while it resets: a NACK, exactly as it happens on the board.",
      "Ahora el sensor no reconoce su dirección mientras se reinicia: un NACK, igual que en la placa.",
    );
    const porque = p.getByText("The program spoke to a chip that was still starting.").first();
    await s.mover(porque);
    await s.hablar(
      "And FirmLab says why: the program spoke to a chip that was still starting.",
      "Y FirmLab dice por qué: el programa le habló a un chip que todavía estaba arrancando.",
    );

    // ideal times: the simulator that never refuses
    const ideal = p.getByRole("radio", { name: /Ideal times/ }).first();
    await s.mostrar(ideal, "center");
    await s.voz("Switch to ideal timing, and the same broken code passes.", "Con tiempos ideales, el mismo código con el error pasa.");
    await s.clic(ideal, 500);
    // a run from the start: its log has only what happens with ideal times
    await s.clic(p.getByRole("button", { name: "Stop" }).first(), 500);
    await correr(s, /^Compile and run/);
    await s.mostrar(log, "center");
    await s.esperarVoz();
    await s.hablar(
      "That's why drivers that work in a simple simulator fail on hardware. Here, you find the bug before you flash.",
      "Por eso los drivers que funcionan en un simulador simple fallan en el hardware. Aquí encuentras el error antes de grabar la placa.",
    );
    await s.clic(p.getByRole("button", { name: "Stop" }).first(), 600);
    await s.mostrar(p.getByRole("heading", { name: "Find the hidden fault" }).first(), "start");
    await s.hablar(
      "Then practise alone: each kit has data to analyse, a program with a hidden fault, clues when you need them, and a report to write.",
      "Después practicas por tu cuenta: cada kit trae datos para analizar, un programa con una falla escondida, pistas si las necesitas y un informe por escribir.",
    );
    await s.esperar(800);
  },
};
export default guion;
