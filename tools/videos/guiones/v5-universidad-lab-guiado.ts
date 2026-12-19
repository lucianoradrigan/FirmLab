// V5 · Universidad: un lab guiado. SEN-01 (el escaneo del bus I²C): un paso que se marca a mano, uno
// que se marca solo cuando la simulación muestra lo esperado, y una pista de PhD Radrigan.
import type { Guion } from "../lib.ts";

const guion: Guion = {
  id: "v5-universidad-lab-guiado",
  titulo: { es: "Universidad: un lab guiado", en: "University: a guided lab" },
  seccion: "universidad",
  inicio: "/lessons/SEN-01",
  portada: 35,
  async grabar(s) {
    const p = s.page;
    await s.empezar();
    await s.contar("Un lab guiado de Universidad: SEN-01, encontrar cada dispositivo del bus I²C.", "A guided University lab: SEN-01, finding every device on the I²C bus.", 3400);
    await s.mostrar(p.getByRole("heading", { name: /^Conexión/ }).first(), "start");
    await s.contar("Trae el cableado, el esquemático y el código; aquí vamos a los pasos.", "It brings the wiring, the schematic and the code; here we go to the steps.", 3000);
    const steps = p.getByRole("heading", { name: /^Pasos/ }).first();
    await s.mostrar(steps, "start");
    await s.contar("Cada paso dice qué hacer, qué deberías ver y cómo se comprueba.", "Each step says what to do, what you should see and how it is checked.", 3200);
    s.decir("El primero es leer el código: se marca a mano cuando lo hiciste.", "The first one is reading the code: you tick it yourself when done.");
    await s.clic(p.getByRole("checkbox", { name: /Lo hice/ }).first(), 1400);
    const second = p.getByText("Ver responder a los sensores.").first();
    // «Next» opens once the tick is saved; click again if the first click came too early
    for (let i = 0; i < 3 && !(await second.isVisible().catch(() => false)); i++) await s.clic(p.getByRole("button", { name: /^Siguiente paso/ }).first(), 1200);
    await second.waitFor({ timeout: 5000 });
    await s.contar("El segundo se marca solo: hay que correr el escaneo y ver las direcciones.", "The second ticks itself: run the scan and see the addresses.", 3400);

    // run the driver in the browser: the step passes on its own
    const run = p.getByRole("button", { name: "Correr" }).first();
    await s.mostrar(run, "center");
    s.decir("La vista previa corre el driver en el navegador, compilado a WebAssembly.", "The preview runs the driver in the browser, compiled to WebAssembly.");
    await s.clic(run, 600);
    const count = p.getByText(/dispositivo\(s\) en el bus/).first();
    await count.waitFor({ timeout: 60000 });
    await s.mostrar(count, "center");
    await s.contar("Responden cinco dispositivos, cada uno en su dirección del bus…", "Five devices answer, each at its own bus address…", 3400);
    await s.mostrar(second, "start");
    await s.contar("…y el paso 2 ya está comprobado: la salida del emulador coincide.", "…and step 2 is already checked: the emulator's output matches.", 3600);

    // a hint from the tutor
    s.decir("¿Atascado? PhD Radrigan da pistas, una a la vez, sin regalar la respuesta.", "Stuck? PhD Radrigan gives hints, one at a time, without giving the answer away.");
    await s.clic(p.getByRole("button", { name: /Pedirle una pista a PhD Radrigan/ }).first(), 3400);
    const more = p.getByRole("button", { name: "Otra pista" }).first();
    if (await more.isVisible().catch(() => false)) await s.clic(more, 3000);
    s.decir("Y «¿Por qué funciona?» explica lo que pasó en el bus.", "And «Why does it work?» explains what happened on the bus.");
    await s.clic(p.getByText("¿Por qué funciona?").first(), 4000);
  },
};
export default guion;
