import { useNavigate } from "react-router";
import { newProject } from "@/domain/integration";
import { SENSOR_NETWORK_ID, withSensorNetwork } from "@/domain/iot-presets";
import { useGuideText } from "./guide-text";
import { GUIDES, guideState } from "./guides";
import { projectPath } from "./paths";
import { projectStore, useProjects } from "./project-store";

/**
 * Starting a multi-board guided lab: it opens the project already made from it, or makes one
 * (its boards, links and one increment per step), which then shows in Projects as "from the guide".
 */
export function useStartGuide(): (id: string) => void {
  const projects = useProjects();
  const navigate = useNavigate();
  const text = useGuideText();
  return (id: string) => {
    const guide = GUIDES.find((g) => g.id === id);
    if (!guide) return;
    const existing = projects.find((p) => p.guide === id);
    if (existing) {
      void navigate(projectPath(existing.id));
      return;
    }
    const state = guideState(guide, (s) => text.step(id, s, "title"));
    const project = newProject(text.title(id), id === SENSOR_NETWORK_ID ? withSensorNetwork(state) : state, new Date(), id);
    projectStore.put(project);
    void navigate(projectPath(project.id));
  };
}
