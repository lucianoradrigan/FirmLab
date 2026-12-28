// V5 · PCB design: the reference board in 3D, one step of a KiCad tutorial with its board in the
// page, the capacitor exercise, a fault to find, a calculator, and a project checked by KiCad's own
// ERC and DRC. The last board has one error on purpose.
import type { Guion } from "../lib.ts";

const guion: Guion = {
  id: "v5-pcb-design",
  titulo: { es: "Universidad: diseño de PCB con KiCad", en: "University: PCB design with KiCad" },
  seccion: "universidad",
  inicio: "/pcb?board=esp32-s3-devkitc1",
  portada: 41,
  async grabar(s) {
    const p = s.page;
    await p.locator("canvas").first().waitFor({ timeout: 30000 }).catch(() => {});
    await p.waitForTimeout(3000);
    await s.empezar();
    await s.voz("FirmLab also teaches you to design the board itself, in KiCad 10, from the schematic to the files for the factory.", "FirmLab también enseña a diseñar la placa misma, en KiCad 10, desde el esquemático hasta los archivos para la fábrica.");
    await s.clic(p.getByRole("button", { name: "Turn left" }).first(), 900);
    await s.clic(p.getByRole("button", { name: "Turn left" }).first(), 900);
    await s.clic(p.getByRole("button", { name: "Turn right" }).first(), 900);
    await s.esperarVoz();
    await s.voz("Six topics in order, with sixteen guided tutorials, and tools you use right on the page.", "Seis temas en orden, con dieciséis tutoriales guiados, y herramientas que usas en la misma página.");
    await s.mostrar(p.getByRole("heading", { name: "Your route" }).first(), "start");
    await s.esperar(1300);
    await s.mostrar(p.getByRole("heading", { name: "Tools", exact: true }).first(), "start");
    await s.esperarVoz();

    // a tutorial step
    await p.goto(s.url("/pcb/tutorials/guided-kicad-mini-tutorial-compare-two-buck-converter-layouts?step=6"), { waitUntil: "networkidle" });
    await s.esperar(900);
    await s.voz("Each step says what to do in KiCad, and shows how it must look before and after.", "Cada paso dice qué hacer en KiCad, y muestra cómo debe verse antes y después.");
    await s.mostrar(p.getByRole("heading", { name: /^Step \d+ of/ }).first(), "start");
    await s.esperar(900);
    const antes = p.getByRole("button", { name: "Before", exact: true }).or(p.getByText("Before", { exact: true })).first();
    await s.clic(antes, 1500);
    await s.clic(p.getByRole("button", { name: "After", exact: true }).or(p.getByText("After", { exact: true })).first(), 900);
    await s.esperarVoz();
    await s.voz("What you must see, the usual mistake, and that step's project, to open in KiCad or look at right here.", "Lo que debes ver, el error típico, y el proyecto de ese paso, para abrirlo en KiCad o mirarlo aquí mismo.");
    await s.mostrar(p.getByRole("heading", { name: "Usual mistake" }).first(), "center");
    await s.esperar(1200);
    const ver = p.getByRole("button", { name: "Look at the board here" }).first();
    await s.clic(ver, 300);
    s.pausar();
    await p.waitForTimeout(5000);
    s.seguir();
    await s.bajar(260);
    await s.esperarVoz();
    await s.esperar(1500);

    // the exercise: the capacitor to its pin
    await p.goto(s.url("/pcb/exercises"), { waitUntil: "networkidle" });
    await s.esperar(700);
    const caja = p.locator("[data-exercise=loop]");
    await s.mostrar(caja, "start");
    await s.voz("Then practise. Drag the capacitor to its pin, and the current loop is measured as you move it.", "Después, practica. Arrastra el condensador hasta su pin, y el lazo de corriente se mide mientras lo mueves.");
    const c1 = caja.getByRole("button", { name: /^Capacitor C1/ }).first();
    const b = (await caja.locator("svg").first().boundingBox())!;
    const en = (x: number, y: number) => ({ x: b.x + (x / 22) * b.width, y: b.y + (y / 14) * b.height });
    await s.mover(c1);
    await s.arrastrar(en(17, 3), en(9.5, 6));
    await caja.getByText("Done.", { exact: true }).waitFor({ timeout: 4000 });
    await s.esperarVoz();
    await s.esperar(900);

    // a fault
    await p.goto(s.url("/pcb/faults?case=m08"), { waitUntil: "networkidle" });
    await s.esperar(700);
    await s.mostrar(p.locator("#fault-title"), "start");
    await s.voz("Or find the fault: twenty-three teaching boards, each with one mistake. Here, a regulator that makes noise.", "O encuentra la falla: veintitrés placas de estudio, cada una con un error. Aquí, un regulador que hace ruido.");
    await s.mover(p.getByRole("button", { name: /The input capacitors are far/ }).first());
    await s.esperarVoz();
    await s.clic(p.getByRole("button", { name: /The input capacitors are far/ }).first(), 700);
    await s.hablar("Choose what is wrong, and compare it with the corrected board.", "Elige qué está mal y compárala con la placa corregida.", 1200);

    // a calculator
    await p.goto(s.url("/pcb/calculators/trace"), { waitUntil: "networkidle" });
    await s.esperar(700);
    await s.voz("The calculators use the handbook's formulas: change the current, and the trace width follows.", "Las calculadoras usan las fórmulas del libro: cambia la corriente, y el ancho de la pista la sigue.");
    const amp = p.getByLabel(/^Current/).first();
    await s.clic(amp, 200);
    await s.tecla("Control+a", 200);
    await s.escribir("1.5", 260);
    await s.esperar(1300);
    await s.tecla("Control+a", 200);
    await s.escribir("4", 260);
    await s.esperarVoz();
    await s.esperar(900);

    // KiCad's own check
    await p.goto(s.url("/pcb/check"), { waitUntil: "networkidle" });
    await s.esperar(600);
    await s.voz("When your project is ready, upload it: KiCad itself runs the electrical and design rule checks on the server.", "Cuando tu proyecto está listo, súbelo: el propio KiCad corre en el servidor las revisiones eléctricas y de reglas de diseño.");
    await s.mover(p.getByText("Choose File").or(p.locator("input[type=file]")).first());
    await s.esperar(900);
    await s.clic(p.getByRole("button", { name: "Try the shield with an error" }).first(), 1200);
    s.pausar();
    await p.getByRole("heading", { name: "DRC (board)" }).first().waitFor({ timeout: 90000 });
    s.seguir();
    await s.mostrar(p.getByRole("heading", { name: "DRC (board)" }).first(), "center");
    await s.bajar(120);
    await s.esperarVoz();
    await s.voz("This sample has two tracks too close. Each message is explained, with its page in the handbook.", "Este ejemplo tiene dos pistas demasiado juntas. Cada aviso se explica, con su página del libro.");
    await s.mover(p.getByRole("link", { name: /handbook/ }).first());
    await s.esperarVoz();
    await s.esperar(500);

    // the finished board
    await p.goto(s.url("/pcb/reference"), { waitUntil: "networkidle" });
    await s.esperar(500);
    await s.clic(p.getByRole("button", { name: "Top copper" }).first(), 1300);
    await s.voz("And the finished board in 3D, before you order it. You draw it in KiCad; FirmLab guides you and checks it.", "Y la placa terminada en 3D, antes de pedirla. Tú la dibujas en KiCad; FirmLab te guía y la revisa.");
    await s.clic(p.getByRole("button", { name: "3D", exact: true }).first(), 200);
    s.pausar();
    await p.locator("canvas").first().waitFor({ timeout: 30000 });
    await p.waitForTimeout(3000);
    s.seguir();
    await s.mostrar(p.locator("canvas").first(), "center");
    await s.clic(p.getByRole("button", { name: "Turn left" }).first(), 1000);
    await s.clic(p.getByRole("button", { name: "Turn left" }).first(), 1000);
    await s.clic(p.getByRole("button", { name: "Turn left" }).first(), 1000);
    await s.esperarVoz();
    await s.esperar(1000);
  },
};
export default guion;
