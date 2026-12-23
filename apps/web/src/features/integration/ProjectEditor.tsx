import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { boardGroups, runsLinux } from "@/domain/board";
import {
  BUSES,
  type Bus,
  checkProject,
  currentIncrement,
  type Increment,
  newId,
  type Project,
  progressOf,
  restoreSnapshot,
  STATUSES,
  type Status,
  saveSnapshot,
} from "@/domain/integration";
import { projectFile, projectFileName } from "@/domain/project-file";
import { linkWires } from "@/domain/connections/buses";
import { uartRole } from "@/domain/connections/autowire";
import { fixOf } from "@/domain/connections/fixes";
import { checkWiring, describeProject, partNames, simulationOf } from "@/domain/project-wiring";
import { boardPullup } from "@/domain/schematic/netlist";
import { kitPinNote } from "@/platform/board-registry";
import { usePublishScreen } from "@/features/assistant/screen-context";
import { BoardThumb } from "@/features/board/BoardThumb";
import { useBoardList } from "@/platform/board-store";
import { catalog } from "@/platform/module-registry";
import { Icon } from "@/ui/Icon";
import { useGuideText } from "./guide-text";
import { guideById } from "./guides";
import styles from "./Integration.module.css";
import { LinkWires } from "./LinkWires";
import { useModuleText } from "./module-text";
import { ProjectChecks } from "./ProjectChecks";
import { ProjectCode } from "./ProjectCode";
import { ProjectViews } from "./views/ProjectViews";
import { ProjectParts } from "./ProjectParts";
import { ProjectSimulation } from "./ProjectSimulation";
import { IotSection } from "./iot/IotSection";
import { PROJECTS_PATH } from "./paths";
import { projectStore, useProjects } from "./project-store";
import { useUndo } from "./use-undo";

const isBus = (v: string): v is Bus => (BUSES as readonly string[]).includes(v);
const isStatus = (v: string): v is Status => (STATUSES as readonly string[]).includes(v);

/**
 * One integration project: its boards, how they connect, the increments to build in order (a
 * guided lab's carry its text and code), and the saved increments to look back at or return to.
 */
export function ProjectEditor({ projectId }: { projectId: string }) {
  const { t, i18n } = useTranslation("integration");
  const text = useGuideText();
  const project = useProjects().find((p) => p.id === projectId);
  const boards = useBoardList();
  const [label, setLabel] = useState("");
  const [saved, setSaved] = useState(false);
  // Etapa 26.4: undo and redo, with the buttons and Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y (not while typing).
  const history = useUndo<Project>(projectId);
  const shortcut = useRef<((e: KeyboardEvent) => void) | null>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => shortcut.current?.(e);
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const moduleText = useModuleText();
  // Etapa 26.2: a straight UART and an I²C without pull-ups are checked too.
  const wiring = project
    ? checkWiring(project, catalog, {
        uartRole: (b, pin) => uartRole(catalog, b, pin),
        hasPullups: (b) => {
          const pinOf = (need: string) =>
            (project.parts ?? []).flatMap((x) => (x.board === b ? (catalog.module(x.module)?.signals ?? []).filter((s) => s.needs === need).map((s) => x.pins[s.name]) : [])).find(Boolean);
          return boardPullup(b, pinOf("i2c-sda"), pinOf("i2c-scl"), kitPinNote) !== null || project.pullups?.[b] !== false;
        },
      })
    : [];
  // PhD Radrigan sees the project the student has open (boards, wires, parts, what the checks found).
  usePublishScreen("project", project ? describeProject(project.name, project, catalog, wiring) : "");

  const travel = (to: Project | undefined) => {
    if (!to) return;
    projectStore.put({ ...to, updated: new Date().toISOString() });
    setSaved(false);
  };
  const undo = () => travel(project && history.undo(project));
  const redo = () => travel(project && history.redo(project));
  useEffect(() => {
    shortcut.current = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable='true']")) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) undo();
      else if ((k === "z" && e.shiftKey) || k === "y") redo();
      else return;
      e.preventDefault();
    };
  });

  if (!project) {
    return (
      <div className={styles.page}>
        <p>{t("editor.notFound")}</p>
        <Link to={PROJECTS_PATH}>{t("editor.back")}</Link>
      </div>
    );
  }

  const guide = guideById(project.guide);
  const boardOf = (id: string) => boards.find((b) => b.id === id);
  const nameOf = (id: string) => boardOf(id)?.display.short ?? id;
  const isMpu = (id: string) => {
    const b = boardOf(id);
    return b ? runsLinux(b) : false;
  };
  const update = (change: Partial<Project>) => {
    const keys = Object.keys(change);
    const typing = keys.length === 1 && (keys[0] === "name" || keys[0] === "code") ? keys[0] : undefined;
    history.record(project, typing);
    projectStore.put({ ...project, ...change, updated: new Date().toISOString() });
    setSaved(false);
  };
  const setIncrement = (id: string, change: Partial<Increment>) =>
    update({ increments: project.increments.map((i) => (i.id === id ? { ...i, ...change } : i)) });
  const move = (index: number, by: -1 | 1) => {
    const list = [...project.increments];
    const [item] = list.splice(index, 1);
    if (!item) return;
    list.splice(index + by, 0, item);
    update({ increments: list });
  };

  const { done, total } = progressOf(project);
  const now = currentIncrement(project);
  const warnings = checkProject(project, isMpu);
  const parts = project.parts ?? [];
  const names = partNames(parts);
  const partName = (id: string) => {
    const part = parts.find((x) => x.id === id);
    return part ? `${moduleText.name(part.module)}${names.get(id) !== part.module ? ` (${names.get(id) ?? ""})` : ""}` : id;
  };
  const projectBoards = project.boards.flatMap((id) => boardOf(id) ?? []);
  const download = () => {
    const url = URL.createObjectURL(new Blob([projectFile(project)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = projectFileName(project);
    a.click();
    URL.revokeObjectURL(url);
  };
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className={styles.page}>
      <p>
        <Link to={PROJECTS_PATH} className={styles.back}>
          <Icon name="back" size={16} /> {t("editor.back")}
        </Link>
      </p>
      <header className={styles.head}>
        <label className={styles.field}>
          <span>{t("editor.name")}</span>
          <input className={styles.nameInput} value={project.name} maxLength={80} onChange={(e) => update({ name: e.target.value })} />
        </label>
        {guide ? <p className={styles.lead}>{text.summary(guide.id)}</p> : null}
        <p className={styles.meta}>{t("projects.progress", { done, total })}</p>
        <progress max={Math.max(total, 1)} value={done} aria-label={t("projects.progress", { done, total })} />
        <p className={styles.fileRow}>
          <button type="button" className={styles.secondary} onClick={undo} disabled={!history.canUndo} aria-keyshortcuts="Control+Z">
            {t("editor.undo")}
          </button>
          <button type="button" className={styles.secondary} onClick={redo} disabled={!history.canRedo} aria-keyshortcuts="Control+Shift+Z Control+Y">
            {t("editor.redo")}
          </button>
          <button type="button" className={styles.secondary} onClick={download}>
            {t("file.export")}
          </button>
        </p>
      </header>

      {warnings.length ? (
        <ul className={styles.warnings} aria-live="polite">
          {warnings.map((w) => (
            <li key={`${w.kind}-${"board" in w ? w.board : "index" in w ? w.index : ""}`}>
              <Icon name="warning" size={16} />
              {w.kind === "unlinked"
                ? t("editor.warnings.unlinked", { board: nameOf(w.board) })
                : w.kind === "strayLink" || w.kind === "selfLink"
                  ? t(`editor.warnings.${w.kind}`, { n: w.index + 1 })
                  : t(`editor.warnings.${w.kind}`)}
            </li>
          ))}
        </ul>
      ) : null}

      <section aria-labelledby="boards-title" className={styles.section}>
        <div className={styles.sectionHead}>
          <h3 id="boards-title">{t("editor.boards")}</h3>
          <p>{t("editor.boardsHint")}</p>
        </div>
        {boardGroups(boards).map((g) => (
          <fieldset key={g.key} className={styles.boardGroup}>
            <legend>{t(`switcher.groups.${g.key}`, { ns: "common" })}</legend>
            {g.boards.map((b) => {
              const on = project.boards.includes(b.id);
              return (
                <label key={b.id} className={styles.boardChoice} data-on={on || undefined}>
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() =>
                      update({ boards: on ? project.boards.filter((id) => id !== b.id) : [...project.boards, b.id] })
                    }
                  />
                  <span className={styles.choiceThumb} aria-hidden="true">
                    <BoardThumb board={b} />
                  </span>
                  <span>{b.display.short}</span>
                </label>
              );
            })}
          </fieldset>
        ))}
      </section>

      <section aria-labelledby="links-title" className={styles.section}>
        <div className={styles.sectionHead}>
          <h3 id="links-title">{t("editor.links")}</h3>
          <p>{t("editor.linksHint")} {t("links.auto")}</p>
        </div>
        <ol className={styles.links}>
          {project.links.map((l, i) => {
            // Etapa 26.2: changing a board or the bus puts the bus's wires again (UART crossed).
            const set = (change: Partial<typeof l>) => {
              const next = { ...l, ...change };
              const auto = change.bus !== undefined || change.from !== undefined || change.to !== undefined ? { wires: linkWires(catalog, next.from, next.to, next.bus) } : {};
              update({ links: project.links.map((x, k) => (k === i ? { ...next, ...auto } : x)) });
            };
            const options = project.boards.includes(l.from) && project.boards.includes(l.to) ? project.boards : [...new Set([...project.boards, l.from, l.to])];
            return (
              <li key={i} className={styles.link}>
                <label className={styles.field}>
                  <span>{t("editor.from")}</span>
                  <select value={l.from} onChange={(e) => set({ from: e.target.value })}>
                    {options.map((id) => (
                      <option key={id} value={id}>
                        {nameOf(id)}
                      </option>
                    ))}
                  </select>
                </label>
                <Icon name="arrow" size={16} />
                <label className={styles.field}>
                  <span>{t("editor.to")}</span>
                  <select value={l.to} onChange={(e) => set({ to: e.target.value })}>
                    {options.map((id) => (
                      <option key={id} value={id}>
                        {nameOf(id)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={styles.field}>
                  <span>{t("editor.bus")}</span>
                  <select value={l.bus} onChange={(e) => isBus(e.target.value) && set({ bus: e.target.value })}>
                    {BUSES.map((bus) => (
                      <option key={bus} value={bus}>
                        {t(`buses.${bus}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" className={styles.quiet} onClick={() => update({ links: project.links.filter((_, k) => k !== i) })}>
                  {t("editor.remove")}
                </button>
                {["wifi-mqtt", "ble", "espnow", "ethernet", "usb-serial"].includes(l.bus) ? null : (
                  <LinkWires from={boardOf(l.from)} to={boardOf(l.to)} wires={l.wires ?? []} onChange={(wires) => set({ wires })} ground={l.ground !== false} onGround={(ground) => set({ ground })} />
                )}
              </li>
            );
          })}
        </ol>
        <p>
          <button
            type="button"
            className={styles.secondary}
            disabled={project.boards.length < 2}
            onClick={() => {
              const [from = "", to = ""] = project.boards;
              update({ links: [...project.links, { from, to, bus: "uart", wires: linkWires(catalog, from, to, "uart") }] });
            }}
          >
            {t("editor.addLink")}
          </button>
        </p>
      </section>

      <ProjectParts boards={projectBoards} state={project} names={names} onChange={(next) => update({ parts: next })} onPullups={(pullups) => update({ pullups })} />
      <ProjectChecks
        warnings={wiring}
        canFix={(w) => fixOf(project, catalog, w) !== null}
        onFix={(w) => {
          const fixed = fixOf(project, catalog, w);
          if (fixed) update(fixed);
        }}
        partName={partName}
        partBoard={(id) => parts.find((x) => x.id === id)?.board ?? ""}
        boardOf={boardOf}
      />
      <ProjectViews
        name={project.name}
        state={project}
        updated={project.updated}
        revision={project.snapshots.length + 1}
        boards={projectBoards}
        boardOf={boardOf}
        partLabel={(id) => names.get(id) ?? id}
        onLayout={(layout) => update({ layout })}
        code={(focus) => (
          <ProjectCode
            name={project.name}
            state={project}
            boards={projectBoards}
            focusBoard={focus.board}
            focusWords={focus.words}
            {...(focus.what ? { focusWhat: focus.what } : {})}
            onCode={(board, code) => update({ code: { ...project.code, [board]: code } })}
          />
        )}
      />
      <ProjectSimulation sim={simulationOf(project, catalog)} boardOf={boardOf} partName={partName} />
      <IotSection iot={project.iot} boards={projectBoards} onChange={(iot) => update({ iot })} />

      <section aria-labelledby="increments-title" className={styles.section}>
        <div className={styles.sectionHead}>
          <h3 id="increments-title">{t("editor.increments")}</h3>
          <p>{t("editor.incrementsHint")}</p>
        </div>
        <ol className={styles.increments}>
          {project.increments.map((inc, index) => {
            const step = guide && inc.step !== undefined ? guide.steps[inc.step] : undefined;
            return (
              <li key={inc.id} className={styles.increment} data-status={inc.status} data-now={inc.id === now?.id || undefined}>
                <div className={styles.incHead}>
                  <span className={styles.incN}>{index + 1}</span>
                  <label className={styles.field}>
                    <span className="visually-hidden">{t("editor.incrementTitle")}</span>
                    <input value={inc.title} maxLength={120} onChange={(e) => setIncrement(inc.id, { title: e.target.value })} />
                  </label>
                  {inc.id === now?.id ? <span className={styles.nowTag}>{t("editor.current")}</span> : null}
                  <label className={styles.field}>
                    <span className="visually-hidden">{t("editor.status")}</span>
                    <select
                      value={inc.status}
                      onChange={(e) => isStatus(e.target.value) && setIncrement(inc.id, { status: e.target.value })}
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {t(`editor.statuses.${s}`)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {step && guide && inc.step !== undefined ? (
                  <div className={styles.guideStep}>
                    <p className={styles.meta}>{t("editor.guideStep", { n: inc.step + 1 })}</p>
                    <p>{text.step(guide.id, inc.step, "text")}</p>
                    {step.code.map((c) => (
                      <figure key={`${c.board}-${c.file}`} className={styles.code}>
                        <figcaption>
                          {nameOf(c.board)} · {c.lang} · <code>{c.file}</code>
                        </figcaption>
                        <pre dir="ltr">
                          <code>{c.code}</code>
                        </pre>
                      </figure>
                    ))}
                    <p className={styles.check}>
                      <Icon name="check" size={16} /> <b>{t("editor.check")}:</b> {text.step(guide.id, inc.step, "check")}
                    </p>
                  </div>
                ) : null}
                <label className={styles.field}>
                  <span>{t("editor.notes")}</span>
                  <textarea
                    rows={2}
                    value={inc.notes}
                    placeholder={t("editor.notesPlaceholder")}
                    onChange={(e) => setIncrement(inc.id, { notes: e.target.value })}
                  />
                </label>
                <div className={styles.incTools}>
                  <button type="button" className={styles.quiet} disabled={index === 0} onClick={() => move(index, -1)}>
                    {t("editor.up")}
                  </button>
                  <button
                    type="button"
                    className={styles.quiet}
                    disabled={index === project.increments.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    {t("editor.down")}
                  </button>
                  <button
                    type="button"
                    className={styles.quiet}
                    onClick={() => update({ increments: project.increments.filter((i) => i.id !== inc.id) })}
                  >
                    {t("editor.remove")}
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
        <p>
          <button
            type="button"
            className={styles.secondary}
            onClick={() =>
              update({
                increments: [...project.increments, { id: newId(), title: t("editor.newIncrement"), notes: "", status: "todo" }],
              })
            }
          >
            {t("editor.addIncrement")}
          </button>
        </p>
      </section>

      <section aria-labelledby="history-title" className={styles.section}>
        <div className={styles.sectionHead}>
          <h3 id="history-title">{t("editor.history")}</h3>
        </div>
        <form
          className={styles.newForm}
          onSubmit={(e) => {
            e.preventDefault();
            projectStore.put(saveSnapshot(project, label.trim() || (now?.title ?? project.name)));
            setLabel("");
            setSaved(true);
          }}
        >
          <label className={styles.field}>
            <span>{t("editor.saveLabel")}</span>
            <input value={label} maxLength={120} placeholder={t("editor.savePlaceholder")} onChange={(e) => setLabel(e.target.value)} />
          </label>
          <button type="submit" className={styles.primary}>
            <Icon name="check" size={16} /> {t("editor.save")}
          </button>
          <span role="status" className={styles.meta}>
            {saved ? t("editor.saved") : ""}
          </span>
        </form>
        {project.snapshots.length ? (
          <ol className={styles.history}>
            {project.snapshots.map((s) => {
              const p = progressOf(s.state);
              return (
                <li key={s.id}>
                  <span className={styles.histLabel}>{s.label}</span>
                  <time className={styles.meta} dateTime={s.at}>
                    {date.format(new Date(s.at))}
                  </time>
                  <span className={styles.meta}>{t("editor.historyLine", { done: p.done, total: p.total })}</span>
                  <button
                    type="button"
                    className={styles.quiet}
                    onClick={() => {
                      if (window.confirm(t("editor.restoreConfirm", { label: s.label }))) projectStore.put(restoreSnapshot(project, s.id));
                    }}
                  >
                    {t("editor.restore")}
                  </button>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className={styles.empty}>{t("editor.historyNone")}</p>
        )}
      </section>
    </div>
  );
}
