// V1 · Qué es FirmLab (2 min como máximo; corto para el presupuesto de 25 MB): la portada, las dos
// secciones y un vistazo a cada una.
import type { Guion } from "../lib.ts";

const guion: Guion = {
  id: "v1-que-es-firmlab",
  titulo: { es: "Qué es FirmLab", en: "What FirmLab is" },
  seccion: null,
  inicio: "/",
  portada: 3,
  async grabar(s) {
    const p = s.page;
    await s.empezar();
    await s.contar("FirmLab es un laboratorio de firmware y electrónica que corre en el navegador.", "FirmLab is a firmware and electronics lab that runs in the browser.", 3200);
    await s.contar("Las placas son reales, pero simuladas: no hace falta tenerlas.", "The boards are real ones, simulated: you don't need to own them.", 2800);
    await s.mover(p.getByRole("heading", { name: "Colegio", exact: true }));
    await s.contar("Tiene dos secciones. Colegio: el Arduino Uno y un banco 3D, para estudiantes de 14 a 18 años.", "It has two sections. School: the Arduino Uno and a 3D bench, for students aged 14 to 18.", 3600);
    await s.mover(p.getByRole("heading", { name: "Universidad", exact: true }));
    await s.contar("Universidad: varias placas, emulación real del chip, proyectos y diseño de PCB.", "University: several boards, real chip emulation, projects and PCB design.", 3400);
    await s.mostrar(p.getByRole("heading", { name: "Cómo funciona" }), "start");
    await s.contar("Es open source, se instala con un comando y funciona sin internet.", "It's open source, installs with one command and works offline.", 3200);
    await s.mostrar(p.getByRole("button", { name: "Entrar a Colegio" }));

    // Colegio: the projects, and one running on the bench
    s.decir("Entremos a Colegio.", "Let's go into School.");
    await s.clic(p.getByRole("button", { name: "Entrar a Colegio" }), 1400);
    await s.clic(p.getByRole("link", { name: "Proyectos", exact: true }).first(), 1500);
    await s.contar("Diez proyectos guiados, del primer LED a una barrera de estacionamiento.", "Ten guided projects, from a first LED to a parking barrier.", 3000);
    await s.clic(p.getByRole("link", { name: /Semáforo/ }).first(), 1500);
    const bench = p.locator('[role="application"]').first();
    await s.mostrar(p.getByRole("heading", { name: "Pruébalo en el simulador" }), "start");
    await s.contar("Cada proyecto trae su circuito en un banco 3D: el Uno, la protoboard y las piezas.", "Each project brings its circuit on a 3D bench: the Uno, the breadboard and the parts.", 3200);
    await s.mostrar(bench);
    s.decir("Se aprieta «Probar» y el Arduino del simulador ejecuta el programa.", "Press «Test» and the simulated Arduino runs the program.");
    await s.clic(p.getByRole("button", { name: "Probar" }).first(), 4500);

    // Universidad: a guided lab and its schematic (V8 shows the datasheet)
    s.decir("La barra de arriba cambia de sección: ahora, Universidad.", "The bar at the top switches sections: now, University.");
    await s.clic(p.getByText("El curso completo", { exact: false }).first(), 1600);
    await s.clic(p.getByRole("link", { name: "Laboratorios", exact: true }).first(), 1300);
    await s.clic(p.getByRole("link", { name: /Ir a Guiados/ }).first(), 1300);
    await s.contar("Los laboratorios guiados van por temas, con sus pasos, el cableado y el código.", "The guided labs go by topic, with their steps, the wiring and the code.", 3000);
    await s.clic(p.getByRole("link", { name: /^SEN-02/ }).first(), 1600);
    await s.mostrar(p.getByRole("tab", { name: "Esquemático" }).first(), "start");
    await s.contar("Cada lab trae su esquemático, que se exporta a KiCad.", "Each lab brings its schematic, which exports to KiCad.", 3000);
    await s.contar("Todo esto, gratis y en tu computador. Bienvenido a FirmLab.", "All of this, free and on your computer. Welcome to FirmLab.", 3200);
  },
};
export default guion;
