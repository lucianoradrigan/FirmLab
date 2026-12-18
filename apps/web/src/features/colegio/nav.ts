import type { IconName } from "@/ui/Icon";
import { COLEGIO_PATH } from "@/platform/section";

// Etapa 24: the Colegio section's own menu (the Universidad one stays in AppLayout). Short and
// without jargon: the panel and, as they arrive, the projects, your own project, the parts and the
// teachers' pages.
export const COLEGIO_NAV = [
  { to: COLEGIO_PATH, key: "panel", icon: "school", match: /^\/colegio\/?$/ },
] as const satisfies readonly { to: string; key: string; icon: IconName; match: RegExp }[];
