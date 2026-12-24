import * as z from "zod/mini";
import { ARMADOS, type Armado, type ColegioProject } from "@/content/colegio/projects";
import { createPersistentStore, useStore } from "@/lib/storage";
import { courseBuildForMe, courseLipo } from "@/platform/course-options";

// Etapa 28.1.2: what a teacher sets for the bench in this browser: how each project's bench starts
// (built, parts only, empty) and whether «Build it for me» shows. The course's local-config.json can
// hide «Build it for me» for everybody (FIRMLAB_ARMALO=no on the server); it wins over this browser.

const Settings = z.object({
  armado: z.optional(z.record(z.string(), z.enum(ARMADOS))),
  sinArmalo: z.optional(z.boolean()),
  lipo: z.optional(z.boolean()),
});
type Settings = z.infer<typeof Settings>;

const store = createPersistentStore<unknown>("firmlab-colegio-banco-ajustes", {});

function read(raw: unknown): Settings {
  const r = Settings.safeParse(raw);
  return r.success ? r.data : {};
}

export function useBenchSettings() {
  const s = read(useStore(store));
  const course = courseBuildForMe();
  return {
    /** How a project's bench starts: the teacher's choice, or the project's own level. */
    armado: (p: ColegioProject): Armado => s.armado?.[p.id] ?? p.armado,
    /** Whether «Build it for me» shows (the course decides first, then this browser). */
    buildForMe: course ?? !s.sinArmalo,
    /** The course fixed it: the switch here does nothing. */
    courseFixed: course !== null,
    hidden: s.sinArmalo ?? false,
    /** T2c.3: the LiPo kit for motors: off unless the course, or else the teacher here, allows it. */
    lipo: courseLipo() ?? s.lipo ?? false,
    lipoFixed: courseLipo() !== null,
    setLipo(on: boolean) {
      store.set((raw: unknown) => ({ ...read(raw), lipo: on }));
    },
    setArmado(id: string, level: Armado | null) {
      store.set((raw: unknown) => {
        const cur = read(raw);
        const armado = { ...cur.armado };
        if (level) armado[id] = level;
        else delete armado[id];
        return { ...cur, armado };
      });
    },
    setHidden(hidden: boolean) {
      store.set((raw: unknown) => ({ ...read(raw), sinArmalo: hidden }));
    },
  };
}
