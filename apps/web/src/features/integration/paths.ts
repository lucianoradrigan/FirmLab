// Where projects live (Etapa 13.4): inside Labs, next to the guided labs. The old addresses
// (#/integration, #/integration/:projectId) redirect here (app/router.tsx).
export const PROJECTS_PATH = "/lessons/projects";
export const projectPath = (id: string): string => `${PROJECTS_PATH}/${encodeURIComponent(id)}`;
