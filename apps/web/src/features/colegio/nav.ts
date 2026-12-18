import type { IconName } from "@/ui/Icon";
import { COLEGIO_PATH } from "@/platform/section";

// Etapa 24: the Colegio section's own menu (the Universidad one stays in AppLayout), short and
// without jargon.
export const COLEGIO_PATHS = {
  home: COLEGIO_PATH,
  projects: `${COLEGIO_PATH}/proyectos`,
  create: `${COLEGIO_PATH}/crea`,
  parts: `${COLEGIO_PATH}/piezas`,
  teachers: `${COLEGIO_PATH}/docentes`,
  glossary: `${COLEGIO_PATH}/glosario`,
} as const;

export const COLEGIO_NAV = [
  { to: COLEGIO_PATHS.home, key: "panel", icon: "school", match: /^\/colegio\/?$/ },
  { to: COLEGIO_PATHS.projects, key: "projects", icon: "steps", match: /^\/colegio\/proyectos/ },
  { to: COLEGIO_PATHS.create, key: "create", icon: "bulb", match: /^\/colegio\/crea/ },
  { to: COLEGIO_PATHS.parts, key: "parts", icon: "module", match: /^\/colegio\/piezas/ },
  { to: COLEGIO_PATHS.teachers, key: "teachers", icon: "book", match: /^\/colegio\/docentes/ },
] as const satisfies readonly { to: string; key: string; icon: IconName; match: RegExp }[];
