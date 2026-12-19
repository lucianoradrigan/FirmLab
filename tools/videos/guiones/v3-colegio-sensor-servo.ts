// V3 · Colegio: proyecto con sensor y servo. El proyecto 10 (la barrera): «Ármalo por mí», probar,
// acercar el objeto al sensor y ver el servo abrir la barrera, en 3D y en la vista 2D.
import type { Guion } from "../lib.ts";

const guion: Guion = {
  id: "v3-colegio-sensor-servo",
  titulo: { es: "Colegio: proyecto con sensor y servo", en: "School: a project with a sensor and a servo" },
  seccion: "colegio",
  inicio: "/colegio/proyectos/COL-10",
  portada: 30,
  async grabar(s) {
    const p = s.page;
    const stage = p.locator('[role="application"]').first();
    const guide = p.locator('section[aria-labelledby="bench-guide"]');
    const slider = p.locator('input[type="range"]').first();
    await guide.evaluate((e) => e.scrollIntoView({ block: "start" }));
    await p.evaluate(() => window.scrollBy(0, -12));
    await p.waitForTimeout(1200);

    await s.empezar();
    await s.contar("Proyecto final de Colegio: una barrera de estacionamiento.", "School's final project: a parking barrier.", 2800);
    await s.contar("Un sensor de ultrasonido mide la distancia y un servo levanta la barrera.", "An ultrasonic sensor measures the distance and a servo lifts the barrier.", 3200);
    s.decir("«Ármalo por mí» pone todas las piezas y los cables de una vez.", "«Build it for me» places every part and wire at once.");
    await s.clic(p.getByRole("button", { name: "Ármalo por mí" }), 2200);
    await s.contar("Así queda: el Uno, el sensor HC‑SR04, el servo y sus cables.", "Here it is: the Uno, the HC‑SR04 sensor, the servo and their wires.", 3000);
    await s.mostrar(p.getByRole("heading", { name: "Pruébalo en el simulador" }), "start");
    s.decir("Aprietas «Probar» y el programa del proyecto corre en el Arduino simulado.", "Press «Test» and the project's program runs on the simulated Arduino.");
    await s.clic(p.getByRole("button", { name: "Probar" }).first(), 600);
    await p.getByText(/está funcionando/).first().waitFor({ timeout: 90000 });
    await s.esperar(1200);
    // the bench and the cards below it on screen together
    await stage.evaluate((e) => {
      const top = e.getBoundingClientRect().top + window.scrollY - 70;
      window.scrollTo({ top, behavior: "smooth" });
    });
    await s.esperar(1400);
    await s.contar("El monitor serie muestra la distancia que mide el sensor.", "The serial monitor shows the distance the sensor measures.", 2800);

    // bring the object closer with the slider: the object moves on the bench and the servo turns
    const thumb = async (v: number) => {
      const b = (await slider.boundingBox())!;
      const min = Number(await slider.getAttribute("min"));
      const max = Number(await slider.getAttribute("max"));
      return { x: b.x + 8 + ((v - min) / (max - min)) * (b.width - 16), y: b.y + b.height / 2 };
    };
    s.decir("Acercamos el objeto al sensor…", "We bring the object closer to the sensor…");
    await s.arrastrar(await thumb(100), await thumb(6));
    await s.esperar(2200);
    await s.contar("…a menos de 20 cm, el servo gira y la barrera sube.", "…closer than 20 cm, the servo turns and the barrier goes up.", 3400);
    s.decir("Cuando el auto se aleja, la barrera vuelve a bajar.", "When the car moves away, the barrier goes back down.");
    await s.arrastrar(await thumb(6), await thumb(120));
    await s.esperar(3000);

    // the same circuit, flat
    await s.mostrar(guide, "start");
    s.decir("La vista 2D muestra el mismo circuito desde arriba, con la distancia junto al objeto.", "The 2D view shows the same circuit from above, with the distance by the object.");
    await s.clic(p.getByRole("button", { name: "Vista 2D" }), 1200);
    await stage.evaluate((e) => {
      const top = e.getBoundingClientRect().top + window.scrollY - 70;
      window.scrollTo({ top, behavior: "smooth" });
    });
    await s.esperar(1600);
    await s.arrastrar(await thumb(120), await thumb(10));
    await s.esperar(2400);
    await s.contar("El simulador sigue corriendo: la barrera responde igual.", "The simulator keeps running: the barrier responds the same.", 3000);
    await s.arrastrar(await thumb(10), await thumb(100));
    await s.esperar(1500);
    await s.contar("Así se prueba el proyecto antes de armarlo en la mesa.", "That's how you test the project before building it on the table.", 3000);
  },
};
export default guion;
