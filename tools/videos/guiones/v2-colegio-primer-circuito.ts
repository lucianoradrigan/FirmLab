// V2 · Colegio: arma tu primer circuito. El banco 3D del proyecto 1, vacío: se arma en la vista 2D
// (los agujeros se leen mejor en un video), con los cables de dos clics y las piezas donde muestra
// el fantasma; el LED al revés y cómo se arregla; el código, y de vuelta en 3D el LED que parpadea.
import { Banco, type Guion } from "../lib.ts";

const guion: Guion = {
  id: "v2-colegio-primer-circuito",
  titulo: { es: "Colegio: arma tu primer circuito", en: "School: build your first circuit" },
  seccion: "colegio",
  inicio: "/colegio/proyectos/COL-01",
  portada: 24,
  async grabar(s) {
    const p = s.page;
    const banco = new Banco(p);
    const stage = p.locator('[role="application"]').first();
    const guide = p.locator('section[aria-labelledby="bench-guide"]');
    // before the video: project 1 starts built; empty the bench to build it by hand
    await guide.scrollIntoViewIfNeeded();
    await p.getByRole("button", { name: "Vaciar el banco" }).click();
    await p.waitForTimeout(800);
    await guide.evaluate((e) => e.scrollIntoView({ block: "start" }));
    await p.evaluate(() => window.scrollBy(0, -12));
    await p.waitForTimeout(1500);

    await s.empezar();
    await s.contar("Proyecto 1 de Colegio: un LED que se enciende y se apaga solo.", "School project 1: an LED that turns on and off by itself.", 3000);
    s.decir("El banco 3D tiene un Arduino Uno y una protoboard, como la mesa del laboratorio.", "The 3D bench has an Arduino Uno and a breadboard, like the lab table.");
    // a look around: drag on the table to turn the bench
    const sb = (await stage.boundingBox())!;
    await s.arrastrar({ x: sb.x + sb.width * 0.85, y: sb.y + sb.height * 0.88 }, { x: sb.x + sb.width * 0.6, y: sb.y + sb.height * 0.88 });
    await s.esperar(1400);
    await s.clic(p.getByRole("button", { name: "Iso", exact: true }), 1200);
    s.decir("Para armar, la vista 2D muestra la protoboard desde arriba, agujero por agujero.", "To build, the 2D view shows the breadboard from above, hole by hole.");
    await s.clic(p.getByRole("button", { name: "Vista 2D" }), 1600);
    await s.contar("Lo azul muestra dónde va cada cosa en este paso.", "The blue shows where each thing goes in this step.", 2400);

    // 1. power: two wires, each with two clicks
    const w1 = await banco.fantasmas();
    const pts1 = await banco.donde(w1.wires.flatMap((w) => [w.from, w.to]));
    s.decir("Un cable se pone con dos clics: el pin del Arduino y el agujero de la protoboard.", "A wire takes two clicks: the Arduino's pin and the breadboard's hole.");
    for (const w of w1.wires) {
      await s.clic(pts1[w.from]!, 300);
      await s.clic(pts1[w.to]!, 700);
    }
    await s.contar("Así llegan 5 V y GND a los rieles de los costados.", "That brings 5 V and GND to the rails on the sides.", 2400);

    // 2. the resistor and the LED, dragged from the drawer onto their ghosts
    const g2 = await banco.fantasmas();
    const res = g2.items.find((i) => i.ohms !== null);
    const led = g2.items.find((i) => i.ohms === null);
    if (!res || !led) throw new Error(`fantasmas: ${JSON.stringify(g2)}`);
    s.decir("Las piezas se arrastran desde el cajón hasta su lugar.", "Parts are dragged from the drawer to their place.");
    await s.arrastrar(p.getByRole("button", { name: /^Colocar Resistencia 220/ }), res);
    await s.esperar(600);
    await s.arrastrar(p.getByRole("button", { name: /^Colocar LED/ }), led);
    await s.esperar(900);
    await s.foto("tras-piezas");

    // 3. the wire from pin 13
    const g3 = await banco.fantasmas();
    const pts3 = await banco.donde(g3.wires.flatMap((w) => [w.from, w.to]));
    s.decir("Falta un cable: del pin 13 a la fila del LED.", "One wire left: from pin 13 to the LED's row.");
    for (const w of g3.wires) {
      await s.clic(pts3[w.from]!, 300);
      await s.clic(pts3[w.to]!, 900);
    }
    await s.foto("armado");
    await s.contar("¡Armado! El paso se marca solo cuando todo está conectado.", "Built! The step ticks itself once everything is connected.", 2800);

    // the LED turned around: the warning and how to fix it (held by its own body, not the resistor's)
    const ledBody = p.locator(`xpath=//*[name()='g'][*[name()='text'][starts-with(., 'LED')]]/*[name()='rect'][1]`).last();
    // a drag (not a click): out a little, back to its place, R R, let go; measured each time, since
    // the guide above changes height when the step undoes itself
    const girar = async () => {
      const lb = (await ledBody.boundingBox())!;
      const at = { x: lb.x + lb.width / 2, y: lb.y + lb.height / 2 };
      await s.arrastrar(at, { x: at.x + 40, y: at.y + 25 }, async () => {
        await s.mover(at, 450);
        await s.esperar(200);
        await s.tecla("r", 250);
        await s.tecla("r", 250);
      });
    };
    s.decir("¿Y si el LED queda al revés? Lo giramos con la tecla R…", "What if the LED is in backwards? Let's turn it with the R key…");
    await girar();
    await s.esperar(1200);
    s.decir("…y al rato el banco avisa: este LED está al revés.", "…and soon the bench warns: this LED is in backwards.");
    const warn = p.locator("aside").getByText(/al revés/).first();
    await warn.waitFor({ timeout: 15000 });
    await s.mover(warn);
    await s.esperar(1500);
    await s.clic(p.locator("aside summary").first(), 600);
    await s.contar("En la realidad no se quema: simplemente no se enciende, porque la corriente no pasa.", "In real life it doesn't burn out: it just doesn't light, because no current flows.", 3800);
    s.decir("Se arregla girándolo otra vez: la patita larga va hacia el pin.", "Fix it by turning it again: the long leg goes towards the pin.");
    await girar();
    await p.locator("aside").getByText(/Sin avisos/).first().waitFor({ timeout: 15000 });
    await s.contar("Sin avisos: todo está conectado.", "No warnings: everything is connected.", 2200);

    // the code: change the wait, back to 3D, test it
    const code = p.locator("details").filter({ has: p.getByText("El código", { exact: true }) }).first();
    await s.clic(code.locator("summary"), 900);
    const area = code.locator("textarea");
    await s.mostrar(area);
    await s.contar("Este es el programa: enciende el LED, espera 1000 milisegundos y lo apaga.", "This is the program: it turns the LED on, waits 1000 milliseconds and turns it off.", 3600);
    const box = await area.boundingBox();
    const sel = await area.evaluate((t: HTMLTextAreaElement) => {
      const m = /ESPERA\s*=\s*1000/.exec(t.value);
      return m ? m.index + m[0].length - 4 : -1;
    });
    if (sel < 0) throw new Error("no está «ESPERA = 1000» en el código");
    if (box) {
      await s.clic({ x: box.x + box.width * 0.4, y: box.y + box.height * 0.5 }, 300);
      await area.evaluate((t: HTMLTextAreaElement, i) => t.setSelectionRange(i, i + 4), sel);
      s.decir("Lo cambiamos a 200, para que parpadee más rápido.", "Let's change it to 200, so it blinks faster.");
      await s.escribir("200", 180);
      await s.esperar(900);
    }
    await s.mostrar(guide, "start");
    s.decir("De vuelta en 3D, lo probamos: el simulador compila el código y lo ejecuta.", "Back in 3D, we test it: the simulator compiles the code and runs it.");
    await s.clic(p.getByRole("button", { name: "Vista 3D" }), 1200);
    await s.mostrar(p.getByRole("heading", { name: "Pruébalo en el simulador" }), "start");
    await s.clic(p.getByRole("button", { name: "Probar" }).first(), 600);
    await stage.evaluate((e) => e.scrollIntoView({ behavior: "smooth", block: "center" }));
    await p.getByText(/está funcionando/).first().waitFor({ timeout: 90000 });
    await s.esperar(1000);
    await s.contar("El LED parpadea en el banco, igual que en la mesa del laboratorio.", "The LED blinks on the bench, just as on the lab table.", 5000);
  },
};
export default guion;
