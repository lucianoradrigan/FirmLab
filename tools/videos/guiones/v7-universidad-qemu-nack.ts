// V7 · Universidad: emulación real. SEN-03 en QEMU (la ESP32-S3 emulada, el firmware completo): el
// registro I²C; se quita la espera de 2 ms tras el reinicio del BMI270 y aparecen los NACK, como en
// la placa; con tiempos ideales no falla, y por eso un driver anda en un simulador y no en la placa.
import type { Escena, Guion } from "../lib.ts";

/** Compiles and runs; a long build is not shown (the video says so). */
async function correr(s: Escena, boton: RegExp): Promise<void> {
  const p = s.page;
  await s.clic(p.getByRole("button", { name: boton }).first(), 300);
  const running = p.getByText("Corriendo en QEMU ESP32-S3.").first();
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
  id: "v7-universidad-qemu-nack",
  titulo: { es: "Universidad: emulación real", en: "University: real emulation" },
  seccion: "universidad",
  inicio: "/lessons/SEN-03",
  portada: 30,
  async grabar(s) {
    const p = s.page;
    const qemuTab = p.getByRole("button", { name: /QEMU \(firmware completo\)/ }).first();
    await qemuTab.evaluate((e) => e.scrollIntoView({ block: "center" }));
    await p.waitForTimeout(800);

    await s.empezar();
    await s.contar("SEN-03: leer el acelerómetro y el giroscopio BMI270 por I²C, en una ESP32‑S3.", "SEN-03: reading the BMI270 accelerometer and gyroscope over I²C, on an ESP32‑S3.", 3400);
    s.decir("Además del navegador, el lab corre en QEMU: el chip emulado con el firmware completo.", "Besides the browser, the lab runs in QEMU: the emulated chip with the whole firmware.");
    await s.clic(qemuTab, 1200);
    await s.mostrar(p.getByText("Corre el firmware entero en QEMU", { exact: false }).first(), "start");
    await s.contar("El código se compila con ESP‑IDF y el driver habla con el sensor modelado.", "The code builds with ESP‑IDF and the driver talks to the modelled sensor.", 3200);
    s.decir("Compilamos y ejecutamos.", "We build and run it.");
    await correr(s, /^Compilar y ejecutar/);
    await s.mostrar(p.getByText(/Monitor serie · QEMU/).first(), "start");
    await s.contar("El sensor responde: aceleración en mg y giro en mdps, cien veces por segundo.", "The sensor answers: acceleration in mg and rotation in mdps, a hundred times a second.", 3400);
    const log = p.locator("summary").filter({ hasText: "Transacciones I²C" }).first();
    await s.mostrar(log, "center");
    await s.mover(log);
    await s.contar("El registro I²C muestra cada transacción: el registro, el ACK y los datos. Ningún NACK.", "The I²C log shows every transaction: the register, the ACK and the data. No NACK.", 3800);
    await s.clic(p.getByRole("button", { name: "Detener" }).first(), 800);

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
      return { i, len: "bus->delay_ms(bus->ctx, 2);".length, y: (line - (t.scrollTop / lh)) * lh + 14 };
    });
    if (!at) throw new Error("no está la espera tras el reinicio en bmi270.c");
    await s.esperar(600);
    await s.contar("Tras el reinicio por software, el driver espera 2 ms antes de volver a escribir.", "After the soft reset, the driver waits 2 ms before writing again.", 3400);
    const box = (await area.boundingBox())!;
    await s.clic({ x: box.x + 260, y: box.y + at.y }, 300);
    await area.evaluate((t: HTMLTextAreaElement, a) => t.setSelectionRange(a.i, a.i + a.len), at);
    s.decir("¿Qué pasa si quitamos esa espera?", "What happens if we remove that wait?");
    await s.esperar(900);
    await s.escribir("/* sin espera */", 70);
    await s.esperar(800);
    await correr(s, /^Compilar y ejecutar/);
    await s.mostrar(p.getByText(/Monitor serie · QEMU/).first(), "start");
    await s.contar("El driver ya no arranca: el BMI270 no contesta.", "The driver no longer starts: the BMI270 doesn't answer.", 3000);
    await s.mostrar(log, "center");
    const nack = p.getByText(/NACK/).filter({ hasNotText: "transacciones" }).first();
    await s.mover(nack).catch(() => {});
    await s.contar("Mientras el chip se reinicia, no reconoce su dirección: NACK, como se midió en la placa.", "While the chip resets, it doesn't acknowledge its address: NACK, as measured on the board.", 4000);

    // ideal times: the simulator that never refuses
    const ideal = p.getByRole("radio", { name: /Tiempos ideales/ }).first();
    await s.mostrar(ideal, "center");
    s.decir("Con tiempos ideales, el mismo código funciona…", "With ideal times, the same code works…");
    await s.clic(ideal, 500);
    await s.clic(p.getByRole("button", { name: "Reiniciar la placa" }).first(), 2500);
    await s.mostrar(log, "center");
    await s.contar("…por eso un driver puede andar en un simulador y fallar en la placa. Aquí se ve la diferencia.", "…which is why a driver can work in a simulator and fail on the board. Here you see the difference.", 4200);
  },
};
export default guion;
