// V4 · Colegio: para docentes. La planificación de un proyecto, el modo docente (las soluciones), cómo
// empieza el banco en cada proyecto y cómo ocultar «Ármalo por mí»; se comprueba en el proyecto.
import type { Guion } from "../lib.ts";

const guion: Guion = {
  id: "v4-colegio-docentes",
  titulo: { es: "Colegio: para docentes", en: "School: for teachers" },
  seccion: "colegio",
  inicio: "/colegio/docentes",
  portada: 40,
  async grabar(s) {
    const p = s.page;
    await s.empezar();
    await s.contar("«Para docentes» reúne lo que hace falta para usar Colegio en clase.", "«For teachers» gathers what you need to use School in class.", 3000);
    await s.mostrar(p.getByRole("heading", { name: /Tu ruta de aprendizaje/ }), "start");
    await s.contar("Una ruta de 2 a 3 horas para prepararse antes de la primera clase.", "A 2 to 3 hour path to get ready before the first class.", 3000);
    await s.mostrar(p.getByRole("heading", { name: "Planificación por proyecto" }), "start");
    await s.contar("Cada proyecto tiene su planificación, para clases de 45 o de 90 minutos.", "Each project has its lesson plan, for 45 or 90 minute classes.", 3000);
    await s.clic(p.getByRole("link", { name: /Proyecto 2 de 10/ }), 1800);
    await s.contar("Objetivos, cómo empezar y preguntas para conversar con el curso…", "Objectives, how to start and questions to talk over with the class…", 3000);
    await s.mostrar(p.getByRole("heading", { name: "Rúbrica" }), "start");
    await s.contar("…una rúbrica y los errores frecuentes, con cómo ayudar.", "…a rubric and the frequent mistakes, with how to help.", 3000);
    await s.mostrar(p.getByRole("heading", { name: "Solución del desafío" }), "center");
    await s.contar("La solución del desafío queda oculta hasta encender el modo docente.", "The challenge's solution stays hidden until teacher mode is on.", 3000);

    // teacher mode: the solutions and how the bench starts
    await s.clic(p.getByRole("link", { name: "Para docentes" }).first(), 1500);
    await s.mostrar(p.getByRole("heading", { name: "Modo docente" }), "start");
    s.decir("El modo docente se enciende aquí, en este equipo.", "Teacher mode is turned on here, on this computer.");
    await s.clic(p.getByRole("switch", { name: /Mostrar las soluciones/ }).or(p.getByRole("checkbox", { name: /Mostrar las soluciones/ })).first(), 1500);
    await s.contar("Recuerda apagarlo al terminar: las soluciones quedan visibles en ese equipo.", "Remember to turn it off afterwards: the solutions stay visible on that computer.", 3200);
    const bench = p.locator("#t-bench");
    await s.mostrar(bench, "start");
    await s.contar("Con el modo docente aparece «El banco en clase»: cómo empieza el banco en cada proyecto.", "With teacher mode, «The bench in class» appears: how the bench starts in each project.", 3600);
    const sel = p.getByRole("combobox", { name: /Botón que manda/ });
    await s.clic(sel, 400);
    await sel.selectOption("nada");
    await p.keyboard.press("Escape").catch(() => {});
    await s.contar("Por ejemplo, el proyecto 3 empieza vacío: el curso lo arma completo.", "For example, project 3 starts empty: the class builds it all.", 3000);
    s.decir("Y se puede ocultar «Ármalo por mí»; «Siguiente paso» sigue disponible.", "And «Build it for me» can be hidden; «Next step» stays available.");
    await s.clic(p.getByRole("switch", { name: /Ocultar «Ármalo por mí»/ }).or(p.getByRole("checkbox", { name: /Ocultar «Ármalo por mí»/ })).first(), 2600);

    // checked in the project, as a student sees it
    s.decir("Lo comprobamos en el proyecto 3, como lo ve un estudiante.", "Let's check it in project 3, as a student sees it.");
    await s.clic(p.getByRole("link", { name: "Proyectos", exact: true }).first(), 1400);
    await s.clic(p.getByRole("link", { name: /Botón que manda/ }).first(), 1600);
    const guide = p.locator('section[aria-labelledby="bench-guide"]');
    await s.mostrar(guide, "start");
    await s.contar("En el proyecto 3 el banco empieza vacío y no está «Ármalo por mí».", "In project 3 the bench starts empty and «Build it for me» is gone.", 3400);
    await s.contar("Para todo el curso, el servidor lo fija con FIRMLAB_ARMALO=no.", "For the whole course, the server sets it with FIRMLAB_ARMALO=no.", 3000);
  },
};
export default guion;
