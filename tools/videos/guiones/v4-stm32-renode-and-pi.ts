// V4 · Other boards: STM32 in Renode and Python on a Raspberry Pi. The active board changes the whole
// platform; ST-25 (an I²C register read with STM32 HAL) runs in Renode on the server, RPI-BME (the
// BME688 from Python) runs in the browser with Pyodide.
import type { Escena, Guion } from "../lib.ts";

/** Runs the lab's preview and waits until it is running; a slow build pauses the recording. */
async function correr(s: Escena, name: RegExp): Promise<void> {
  const p = s.page;
  await s.clic(p.getByRole("button", { name }).first(), 600);
  const running = p.getByText(/^Running in /).first();
  try {
    await running.waitFor({ timeout: 7000 });
  } catch {
    s.pausar();
    await running.waitFor({ timeout: 300000 });
    s.seguir();
  }
  await s.esperar(2500);
}

const guion: Guion = {
  id: "v4-stm32-renode-and-pi",
  titulo: { es: "Universidad: STM32 en Renode y Raspberry Pi", en: "University: STM32 in Renode and Raspberry Pi" },
  seccion: "universidad",
  inicio: "/lessons/guided?board=nucleo-g474re",
  portada: 68,
  async grabar(s) {
    const p = s.page;
    await s.empezar();
    await s.voz(
      "FirmLab isn't tied to one board. Pick the active board, and the labs, datasheets and 3D models follow it.",
      "FirmLab no está atado a una placa. Eliges la placa activa y los labs, las hojas de datos y los modelos 3D la siguen.",
    );
    const meet = p.getByRole("heading", { name: "Meet the board" }).first();
    await s.mostrar(meet, "start");
    await s.clic(p.getByRole("button", { name: "Turn left" }).first(), 1200);
    await s.clic(p.getByRole("button", { name: "Turn left" }).first(), 1200);
    await s.esperarVoz();
    await s.hablar(
      "This is the NUCLEO‑G474RE. Each labelled point is a real component, linked to the labs that use it.",
      "Esta es la NUCLEO‑G474RE. Cada punto marcado es un componente real, enlazado a los labs que lo usan.",
    );

    // ST-25 in Renode
    await s.mostrar(p.getByRole("link", { name: /^ST-25/ }).first(), "center");
    await s.clic(p.getByRole("link", { name: /^ST-25/ }).first(), 1800);
    await s.voz(
      "On the STM32, labs come in two flavours: STM32duino, or bare STM32 HAL like this I²C register read.",
      "En la STM32 los labs vienen en dos versiones: STM32duino, o STM32 HAL directo, como esta lectura de un registro I²C.",
    );
    await s.mostrar(p.getByRole("button", { name: /^STM32 HAL/ }).first(), "center");
    await s.esperarVoz();
    const run = p.getByRole("button", { name: /^Compile and run/ }).first();
    await s.mostrar(run, "center");
    await s.voz("The firmware is compiled for the real chip and runs in Renode: the same binary you would flash.", "El firmware se compila para el chip real y corre en Renode: el mismo binario que grabarías en la placa.");
    await correr(s, /^Compile and run/);
    // centred: the lab's bar stays fixed over the top of the page
    await s.mostrar(p.getByRole("button", { name: /^Compile and run/ }).first(), "center");
    await s.bajar(150);
    await s.esperarVoz();
    await s.hablar("The HAL driver reads the sensor's chip ID over I²C from the emulated peripheral.", "El driver HAL lee el identificador del sensor por I²C desde el periférico emulado.");
    await s.clic(p.getByRole("button", { name: "Stop" }).first(), 800);

    // the Raspberry Pi: its board page, then its lab
    await s.voz("Now pick another board from the gallery: a Raspberry Pi 5.", "Ahora elegimos otra placa en la galería: una Raspberry Pi 5.");
    await p.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
    await s.esperar(900);
    await s.clic(p.getByRole("link", { name: "Boards", exact: true }).first(), 1500);
    await s.clic(p.getByRole("link", { name: "Raspberry Pi 5", exact: true }).first(), 300);
    // its 3D model takes a moment to load: not in the video
    s.pausar();
    await p.locator("canvas").first().waitFor({ timeout: 30000 }).catch(() => {});
    await p.waitForLoadState("networkidle");
    await p.waitForTimeout(3000);
    await p.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    s.seguir();
    await s.esperarVoz();
    await s.mostrar(p.getByRole("heading", { name: "Meet the board" }).first(), "start");
    await s.hablar("Each board has its page: the 3D model, its pins, its official documents and its labs.", "Cada placa tiene su página: el modelo 3D, sus pines, sus documentos oficiales y sus labs.");
    await s.esperar(600);
    await p.goto(s.url("/lessons/RPI-BME?board=raspberry-pi-5"), { waitUntil: "networkidle" });
    await s.esperar(1200);
    await s.hablar(
      "On the Pi, the labs are Python. This one reads the BME688 with smbus2, using the same compensation maths as the C driver.",
      "En la Pi los labs son Python. Este lee el BME688 con smbus2, con las mismas fórmulas de compensación que el driver en C.",
    );
    const runPy = p.getByRole("button", { name: "Run", exact: true }).first();
    await s.mostrar(runPy, "center");
    await s.voz("Python runs right in the browser with Pyodide, talking to the same register-level sensor model.", "Python corre en el mismo navegador con Pyodide y habla con el mismo modelo del sensor a nivel de registros.");
    await s.clic(runPy, 600);
    const consola = p.getByText(/^Console · /).first();
    try {
      await p.getByText(/°C|temperature|hPa/i).nth(1).waitFor({ timeout: 8000 });
    } catch {
      s.pausar();
      await p.getByText(/°C|temperature|hPa/i).nth(1).waitFor({ timeout: 120000 });
      s.seguir();
    }
    await s.mostrar(consola, "center");
    await s.bajar(130);
    await s.esperarVoz();
    await s.esperar(1500);
    await s.hablar(
      "ESP32, STM32, Arduino and Raspberry Pi: one platform, the same sensors, and the same way of checking your work.",
      "ESP32, STM32, Arduino y Raspberry Pi: una plataforma, los mismos sensores y la misma forma de comprobar tu trabajo.",
    );
    await s.esperar(800);
  },
};
export default guion;
