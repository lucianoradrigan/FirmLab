import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { generateProject } from "@/domain/codegen/generate";
import { PROJECT_LAB } from "@/domain/codegen/runner";
import { newId, newProject, type Part, type Project } from "@/domain/integration";
import { fixOf } from "@/domain/connections/fixes";
import { checkWiring, pinFits, severityOf, usablePins } from "@/domain/project-wiring";
import { COLEGIO_PARTS } from "@/content/colegio/projects";
import { useModuleText } from "@/features/integration/module-text";
import { getBoard } from "@/platform/board-registry";
import { catalog } from "@/platform/module-registry";
import { Button, ButtonRow } from "@/ui/Button";
import { arduinoPin } from "./arduino-pins";
import { type BenchPart, UNO } from "./bench/bench-logic";
import { ColegioBench } from "./bench/ColegioBench";
import { ColegioBuild, EMPTY_BENCH, simParts } from "./bench/ColegioBuild";
import { applyBench } from "@/domain/bench/connect";
import { syncBench } from "@/domain/bench/layout";
import type { Bench } from "@/domain/bench/model";
import { benchContext, signalsOf } from "@/platform/bench-registry";
import { MODULES } from "@/platform/module-registry";
import { BuildViews } from "./BuildViews";
import { BackBar } from "@/ui/BackBar";
import styles from "./Colegio.module.css";
import { ownProjects, useOwnProjects } from "./create-store";
import { COLEGIO_PATHS } from "./nav";
import { autoPins } from "./protection";
import { useCodegenSources } from "./use-code";

// Etapa 24.2: «Crea el tuyo». The Projects editor cut down for Colegio: one board (the Uno), the
// Colegio parts, Arduino only. The engine draws it and writes the starting code; the student's
// code runs on the bench when there is a compiler (course server or Standard), and can always be
// downloaded for the Arduino IDE.

export function CreatePage() {
  const { t } = useTranslation("colegio");
  const projects = useOwnProjects();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  return (
    <section className={styles.page} aria-labelledby="create-title">
      <h1 id="create-title">{t("create.title")}</h1>
      <p className={styles.lead}>{t("create.lead")}</p>
      <form
        className={styles.newForm}
        onSubmit={(e) => {
          e.preventDefault();
          const p = newProject(name.trim() || t("create.untitled"), { boards: [UNO], links: [], increments: [], parts: [] });
          ownProjects.put(p);
          void navigate(`${COLEGIO_PATHS.create}/${p.id}`);
        }}
      >
        <label className={styles.field}>
          <span>{t("create.name")}</span>
          <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={t("create.placeholder")} />
        </label>
        <Button type="submit">{t("create.new")}</Button>
      </form>
      {projects.length ? (
        <ul className={styles.list}>
          {projects.map((p) => (
            <li key={p.id}>
              <Link to={`${COLEGIO_PATHS.create}/${p.id}`} className={styles.item}>
                <span className={styles.itemTitle}>{p.name}</span>
                <span className={styles.meta}>{t("create.partsCount", { count: p.parts?.length ?? 0 })}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.meta}>{t("create.none")}</p>
      )}
    </section>
  );
}

export function CreateEditor() {
  const { projectId } = useParams();
  const { t } = useTranslation("colegio");
  const moduleText = useModuleText();
  const project = useOwnProjects().find((p) => p.id === projectId);
  const navigate = useNavigate();
  const [pick, setPick] = useState<string>(COLEGIO_PARTS[0]);
  const sources = useCodegenSources();
  const uno = getBoard(UNO);
  const mcu = uno ? catalog.mcu(uno.mcu) : undefined;
  const parts = useMemo(() => project?.parts ?? [], [project]);
  const generated = useMemo(() => {
    if (!sources || !project) return null;
    const result = generateProject(project, catalog, sources, { name: project.name, moduleText: (m) => moduleText.name(m.id), frameworks: { [UNO]: "arduino-avr" } });
    const board = result.ok ? result.boards.find((x) => x.board === UNO) : undefined;
    return board ? (board.files[board.main] ?? null) : null;
  }, [sources, project, moduleText]);

  if (!project || !uno) {
    return (
      <section className={styles.page}>
        <h1>{t("create.notFound")}</h1>
        <Link to={COLEGIO_PATHS.create}>{t("create.back")}</Link>
      </section>
    );
  }
  const update = (change: Partial<Project>) => ownProjects.put({ ...project, ...change, updated: new Date().toISOString() });
  // Etapa 28B.5: one circuit, two ways to connect it. The bench (the 3D) and the pin lists below
  // edit the same parts: a change on the bench gives the parts' pins; a pin changed in a list moves
  // that part on the bench.
  const bench = project.bench ?? EMPTY_BENCH;
  const setBench = (next: Bench, base: Project = project) => {
    const ctx = benchContext(base, next);
    const applied = ctx ? applyBench(base, next, ctx, signalsOf) : { ...base, bench: next };
    update({ parts: applied.parts ?? [], bench: next });
  };
  const setParts = (next: Part[]) => {
    const st = { ...project, parts: next };
    const ctx = benchContext(st, bench);
    update({ parts: next, bench: ctx ? syncBench(st, bench, ctx, signalsOf, (m) => MODULES.get(m)?.supply?.min) : bench });
  };
  const colors = new Map(parts.map((p) => [p.id, (p.options as { color?: BenchPart["color"] } | undefined)?.color]));
  const pinsFor = (need: Parameters<typeof pinFits>[3]) => usablePins(uno).filter((p) => /^P[BCD][0-7]$/.test(p) && !["PD0", "PD1"].includes(p) && pinFits(uno, mcu, p, need) === "yes");
  const used = new Map<string, number>();
  for (const part of parts) for (const pin of Object.values(part.pins)) used.set(pin, (used.get(pin) ?? 0) + 1);
  const clash = [...used].filter(([, n]) => n > 1).map(([pin]) => arduinoPin(pin));
  // Etapa 26.6: the engine's checks, in plain words, each with its fix when there is one (a pin
  // left empty, a pin that cannot do the job). Two parts on one pin is said above.
  const problems = checkWiring(project, catalog)
    .filter((w) => severityOf(w) === "error" && "part" in w)
    .map((w) => ({ w, part: "part" in w ? w.part : "", fix: fixOf(project, catalog, w) }));
  const code = project.code?.["main.cpp"] ?? "";
  const running: BenchPart[] = simParts(project, bench, colors);
  const download = () => {
    const url = URL.createObjectURL(new Blob([code], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${project.name.normalize("NFD").replace(/[^A-Za-z0-9]+/g, "_") || "proyecto"}.ino`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <article className={styles.page} aria-labelledby="own-title">
      <BackBar to={COLEGIO_PATHS.create} back={t("create.back")} section={t("create.title")} current={project.name || t("create.untitled")} />
      <label className={styles.field}>
        <span id="own-title">{t("create.name")}</span>
        <input className={styles.nameInput} value={project.name} maxLength={60} onChange={(e) => update({ name: e.target.value })} />
      </label>

      <section className={styles.block} aria-labelledby="own-parts">
        <h2 id="own-parts">{t("create.parts")}</h2>
        <p>{t("create.partsHint")}</p>
        <p className={styles.meta}>{t("create.autoHint")}</p>
        <ol className={styles.ownParts}>
          {parts.map((part) => {
            const module = catalog.module(part.module);
            if (!module) return null;
            return (
              <li key={part.id} className={styles.ownPart}>
                <strong>{moduleText.name(part.module)}</strong>
                {module.signals.map((s) => (
                  <label key={s.name} className={styles.field}>
                    <span>{t(`partsPage.signals.${s.name}` as "partsPage.signals.ANODE", { defaultValue: s.name })}</span>
                    <select value={part.pins[s.name] ?? ""} onChange={(e) => setParts(parts.map((p) => (p.id === part.id ? { ...p, pins: { ...p.pins, [s.name]: e.target.value } } : p)))}>
                      <option value="">{t("create.choosePin")}</option>
                      {pinsFor(s.needs).map((pin) => (
                        <option key={pin} value={pin}>
                          {t("partsPage.pinName", { pin: arduinoPin(pin) })}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                <button type="button" className={styles.tick} onClick={() => setParts(parts.filter((p) => p.id !== part.id))}>
                  {t("create.remove")}
                </button>
              </li>
            );
          })}
        </ol>
        {clash.length ? <p role="alert" className={styles.safety}>{t("create.clash", { pins: clash.join(", ") })}</p> : null}
        {problems.length ? (
          <ul className={styles.safety} role="alert">
            {problems.map(({ w, part, fix }) => (
              <li key={`${w.kind}-${part}`}>
                {t("create.problem", { part: moduleText.name(parts.find((p) => p.id === part)?.module ?? part) })}{" "}
                {fix ? (
                  <button type="button" className={styles.tick} onClick={() => update(fix)}>
                    {t("create.fix")}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        <form
          className={styles.newForm}
          onSubmit={(e) => {
            e.preventDefault();
            // Etapa 26.6: connected on its own, with the kit's 220 Ω for an LED.
            const part: Part = { id: newId(), module: pick, board: UNO, pins: {}, ...(pick === "led" ? { options: { resistor: 220 } } : {}) };
            setParts([...parts, { ...part, pins: autoPins(project, part) }]);
          }}
        >
          <label className={styles.field}>
            <span>{t("create.part")}</span>
            <select value={pick} onChange={(e) => setPick(e.target.value)}>
              {COLEGIO_PARTS.map((id) => (
                <option key={id} value={id}>
                  {moduleText.name(id)}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit">{t("create.add")}</Button>
        </form>
      </section>

      {parts.length ? (
        <section className={styles.block} aria-labelledby="own-views">
          <h2 id="own-views">{t("create.views")}</h2>
          <BuildViews state={project} />
        </section>
      ) : null}

      <section className={styles.block} aria-labelledby="own-code">
        <h2 id="own-code">{t("create.code")}</h2>
        <p>{t("create.codeHint")}</p>
        <ButtonRow>
          <Button disabled={!generated} onClick={() => generated && update({ code: { ...project.code, "main.cpp": generated } })}>
            {t("create.useStarter")}
          </Button>
          <Button disabled={!code} onClick={download}>
            {t("create.download")}
          </Button>
        </ButtonRow>
        <ColegioBench
          lab={PROJECT_LAB}
          parts={running}
          code={code}
          hex={undefined}
          onCodeChange={(c) => update({ code: { ...project.code, "main.cpp": c } })}
          renderBench={(live) => (
            <ColegioBuild
              state={project}
              bench={bench}
              onBench={(b) => setBench(b)}
              live={live}
              guided={false}
              kit={COLEGIO_PARTS}
              title={t("create.benchTitle", { name: project.name || t("create.untitled") })}
              onPlaceNew={(module, at, rot) => {
                const id = newId();
                const part: Part = { id, module, board: UNO, pins: {}, ...(module === "led" ? { options: { resistor: 220 } } : {}) };
                const base = { ...project, parts: [...parts, part] };
                setBench({ ...bench, items: [...bench.items, { id, part: id, at, rot }] }, base);
              }}
              onPartOption={(id, options) => update({ parts: parts.map((p) => (p.id === id ? { ...p, options: { ...p.options, ...options } } : p)) })}
            />
          )}
        />
      </section>

      <p>
        <button
          type="button"
          className={styles.tick}
          onClick={() => {
            if (window.confirm(t("create.confirmDelete", { name: project.name }))) {
              ownProjects.remove(project.id);
              void navigate(COLEGIO_PATHS.create);
            }
          }}
        >
          {t("create.delete")}
        </button>
      </p>
    </article>
  );
}
