import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { PROJECT_LABS } from "@/content/project-labs";
import { ProjectRun } from "@/features/integration/views/ProjectRun";
import shared from "@/features/integration/Integration.module.css";
import { runnerHealthQuery } from "@/domain/emulator/runner-api";
import { labHex } from "@/platform/lab-hex";
import { loadLabSource } from "@/platform/lab-sources";
import { catalog } from "@/platform/module-registry";
import { ChoiceGroup } from "@/ui/ChoiceGroup";
import type { WidgetProps } from "@/widgets/types";
import styles from "./previews.module.css";

/**
 * Línea T, T6: a lab that runs as a project of its own, with its boards, parts and wires fixed and its
 * programs open to change. Nothing is saved: the student's projects stay as they are.
 */
export function ProjectPreview({ lesson }: WidgetProps) {
  const { t } = useTranslation("integration");
  const options = PROJECT_LABS[lesson.id] ?? [];
  const [way, setWay] = useState(options[0]?.way);
  const [own, setOwn] = useState<Readonly<Record<string, string>>>({});
  const option = options.find((o) => o.way === way) ?? options[0];
  const paths = option ? Object.entries(option.sources) : [];
  const { data: sources } = useQuery({
    queryKey: ["lab-sources", ...paths.map(([, p]) => p)],
    queryFn: async () => Object.fromEntries(await Promise.all(paths.map(async ([board, p]) => [board, await loadLabSource(p)] as const))),
    staleTime: Infinity,
  });
  // With no build server (Lite) the Uno runs the lab's own program, already compiled.
  const health = useQuery(runnerHealthQuery);
  const hex = health.isError || (health.data !== undefined && !health.data.docker) ? labHex("arduino-uno-r3", lesson.id) : undefined;
  if (!option || !sources) return null;
  const code = Object.fromEntries(Object.entries(sources).map(([board, text]) => [board, own[board] ?? text]));
  const boards = option.state.boards.flatMap((id) => catalog.board(id) ?? []);
  return (
    <div className={styles.preview}>
      <ChoiceGroup
        label={t(lesson.id === "UNO-07" ? "labRun.wiring" : "labRun.board")}
        choices={options.map((o) => ({ key: o.way, label: t(`labRun.ways.${o.way}`) }))}
        value={option.way}
        onChange={setWay}
      />
      {hex ? <p className={styles.note}>{t("labRun.lite")}</p> : null}
      <ProjectRun key={option.way} hex={hex} name={lesson.id} state={{ ...option.state, code }} boards={boards} />
      {boards.map((b) => (
        <details key={b.id}>
          <summary>{t("labRun.program", { board: b.display.short })}</summary>
          <label className={shared.field}>
            <span className="visually-hidden">{t("labRun.program", { board: b.display.short })}</span>
            <textarea className={shared.codeArea} dir="ltr" spellCheck={false} rows={16} value={code[b.id]} readOnly={hex !== undefined && b.id === "arduino-uno-r3"} onChange={(e) => setOwn((o) => ({ ...o, [b.id]: e.target.value }))} />
          </label>
          <p className={styles.note}>{t("labRun.programHint")}</p>
        </details>
      ))}
    </div>
  );
}
