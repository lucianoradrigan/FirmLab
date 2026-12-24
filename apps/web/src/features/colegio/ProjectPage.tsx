import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { colegioProject, COLEGIO_PROJECTS, LIPO_PROJECT, lipoCode, type LipoCells, lipoHex, projectHex } from "@/content/colegio/projects";
import { useModuleText } from "@/features/integration/module-text";
import { catalog } from "@/platform/module-registry";
import { Icon } from "@/ui/Icon";
import { type BenchSnapshot, brightnessOf, passes, projectStateOf } from "./bench/bench-logic";
import { ColegioBench } from "./bench/ColegioBench";
import { benchChecks } from "@/domain/bench/connect";
import { startBench } from "@/domain/bench/guide";
import { benchContext, signalsOf } from "@/platform/bench-registry";
import { MODULES } from "@/platform/module-registry";
import { useBenchSettings } from "./bench/class-settings";
import { ColegioBuild, EMPTY_BENCH, simParts, useColegioBench } from "./bench/ColegioBuild";
import { BuildViews } from "./BuildViews";
import { labAssembly } from "@/content/lab-assemblies";
import { BackBar } from "@/ui/BackBar";
import styles from "./Colegio.module.css";
import { COLEGIO_PATHS } from "./nav";
import { colegioProgress, useColegioProgress } from "./progress";
import { LipoPanel } from "./LipoPanel";
import { type KitItem, missing, motorLimit, packMiswired, withPack } from "./lipo";
import { HOLDER, powerTexts } from "./power";
import { useProjectNumber, useProjectText } from "./project-text";
import { useColegioCode } from "./use-code";

/** Etapa 24.3: one Colegio project, from what you will build to the extra challenge. */
export function ProjectPage() {
  const { projectId } = useParams();
  const { t } = useTranslation("colegio");
  const text = useProjectText();
  const number = useProjectNumber();
  const moduleText = useModuleText();
  const project = colegioProject(projectId);
  const progress = useColegioProgress();
  const done = useMemo(() => new Set(project ? (progress[project.id] ?? []) : []), [progress, project]);

  const settings = useBenchSettings();
  // Línea T, T2c.3: the LiPo variant, only where the course or the teacher allows it.
  const offered = settings.lipo && project?.id === LIPO_PROJECT;
  const [picked, setCells] = useState<LipoCells | null>(null);
  const cells = offered ? picked : null;
  const [have, setHave] = useState<ReadonlySet<KitItem>>(new Set());
  const [over, setOver] = useState<number | null>(null);
  const own = useColegioCode("project", project?.id);
  const variant = useColegioCode("lipo", offered ? project?.id : undefined);
  const code = cells === null ? own : variant === null ? null : lipoCode(variant, cells);
  // Etapa 28B.5: the project is built on the bench; the simulation runs what the bench connects.
  const state = useMemo(() => (project ? ((s) => (cells === null ? s : withPack(s, cells)))(labAssembly(project.id) ?? projectStateOf(project.parts)) : null), [project, cells]);
  // Etapa 28.1.2: the bench starts as the project's level says (built, parts only, empty)
  const level = project ? settings.armado(project) : "nada";
  const start = useMemo(() => {
    const ctx = state ? benchContext(state, EMPTY_BENCH) : null;
    return state && ctx ? startBench(level, state, ctx, signalsOf, (m) => MODULES.get(m)?.supply?.min) : EMPTY_BENCH;
  }, [state, level]);
  const [bench, setBench] = useColegioBench(`${project?.id ?? ""}${cells === null ? "" : "-lipo"}`, start);
  const colors = useMemo(() => new Map((project?.parts ?? []).map((p) => [p.id, p.color])), [project]);
  const running = useMemo(() => (state ? simParts(state, bench, colors) : []), [state, bench, colors]);

  const miswired = useMemo(() => {
    const ctx = state && cells !== null ? benchContext(state, bench) : null;
    return state && ctx ? packMiswired(benchChecks(state, bench, ctx, signalsOf)) : false;
  }, [state, bench, cells]);
  const pwmPin = running.find((x) => x.module === "dc-motor")?.pins["PWMA"];

  const onSnapshot = useCallback(
    (snap: BenchSnapshot) => {
      if (!project) return;
      if (cells !== null) {
        const duty = pwmPin ? brightnessOf(snap.pins.get(pwmPin)) : 0;
        setOver(duty > motorLimit(cells).duty + 0.005 ? Math.round(duty * 100) / 100 : null);
      }
      project.checks.forEach((check, i) => {
        if (check && !done.has(i) && passes(check, snap)) colegioProgress.markStep(project.id, i);
      });
    },
    [project, done, cells, pwmPin],
  );

  if (!project || !state) {
    return (
      <section className={styles.page}>
        <h1>{t("project.notFound")}</h1>
        <Link to={COLEGIO_PATHS.projects}>{t("project.back")}</Link>
      </section>
    );
  }
  const index = COLEGIO_PROJECTS.indexOf(project);
  const next = COLEGIO_PROJECTS[index + 1];
  const base = text(project.id);
  const list = (key: "build" | "safety" | "guided") => t(`lipo.${key}`, { returnObjects: true }) as readonly string[];
  const p = cells === null ? base : { ...base, build: list("build"), safety: list("safety"), guided: list("guided") };
  const lacks = cells === null ? [] : missing(have);
  const blocked = lacks.length ? t("lipo.blocked", { list: lacks.map((k) => t(`lipo.kit.${k}`)).join("; ") }) : miswired ? t("lipo.blockedBench") : null;
  const material = (item: string) => (catalog.module(item) ? moduleText.name(item) : t(`materials.${item}` as "materials.uno"));

  return (
    <article className={styles.page} aria-labelledby="project-title">
      <BackBar to={COLEGIO_PATHS.projects} back={t("project.back")} section={t("list.title")} current={p.title} />
      <header className={styles.projectHead}>
        <p className={styles.kicker}>{number(project.id)}</p>
        <h1 id="project-title">{p.title}</h1>
        <p className={styles.meta}>{t("project.progress", { done: done.size, total: project.checks.length })}</p>
        <progress max={project.checks.length} value={done.size} aria-label={t("project.progress", { done: done.size, total: project.checks.length })} />
      </header>

      <section aria-labelledby="goal" className={styles.block}>
        <h2 id="goal">{t("project.goal")}</h2>
        <p className={styles.lead}>{p.goal}</p>
        <BuildViews state={state} />
      </section>

      <section aria-labelledby="materials" className={styles.block}>
        <h2 id="materials">{t("project.materials")}</h2>
        <ul className={styles.materials}>
          {project.materials.map((m) => (
            <li key={m.item}>
              <span className={styles.qty}>{m.qty}×</span> {material(cells !== null && m.item === HOLDER ? `lipo-${cells}s` : m.item)}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="build" className={styles.block}>
        <h2 id="build">{t("project.build")}</h2>
        {offered ? (
          <LipoPanel
            cells={cells}
            onCells={(c) => {
              setCells(c);
              setHave(new Set());
              setOver(null);
            }}
            have={have}
            onHave={(k, on) => setHave((h) => new Set(on ? [...h, k] : [...h].filter((x) => x !== k)))}
            over={over}
          />
        ) : null}
        <aside className={styles.safety} aria-label={t("project.safety")}>
          <h3>
            <Icon name="warning" size={18} /> {t("project.safety")}
          </h3>
          <ul>
            {cells === null
              ? powerTexts(project.parts.map((x) => x.module)).map((k) => <li key={k}>{t(`power.${k}`)}</li>)
              : (["usb", "motors", "kit", "ground", "adult", "damaged"] as const).map((k) => <li key={k}>{t(`lipo.rule.${k}`)}</li>)}
            {p.safety.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </aside>
        <ol className={styles.steps}>
          {p.build.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="try" className={styles.block}>
        <h2 id="try">{t("project.try")}</h2>
        <p>{t("project.tryHint")}</p>
        <ColegioBench
          key={`${project.id}-${cells ?? "aa"}`}
          lab={project.id}
          parts={running}
          code={code}
          hex={cells === null ? projectHex(project.id) : lipoHex(cells)}
          blocked={blocked}
          onSnapshot={onSnapshot}
          renderBench={(live) => <ColegioBuild state={state} bench={bench} onBench={setBench} live={live} guided buildForMe={settings.buildForMe} title={t("project.benchTitle", { title: p.title })} />}
        />
        <h3>{t("project.guided")}</h3>
        <ol className={styles.checks}>
          {p.guided.map((s, i) => {
            const ok = done.has(i);
            const check = project.checks[i];
            return (
              <li key={s} className={ok ? styles.checkDone : undefined}>
                <span className={styles.checkMark} aria-hidden="true">
                  {ok ? <Icon name="check" size={18} /> : i + 1}
                </span>
                <span>
                  {s}
                  <span className={styles.visuallyHidden}>{ok ? ` (${t("project.stepDone")})` : ""}</span>
                  {!check && !ok ? (
                    <button type="button" className={styles.tick} onClick={() => colegioProgress.markStep(project.id, i)}>
                      {t("project.didIt")}
                    </button>
                  ) : null}
                  {check && !ok ? <span className={styles.auto}> {t("project.auto")}</span> : null}
                </span>
              </li>
            );
          })}
        </ol>
        {done.size === project.checks.length ? <p className={styles.finished}>{t("project.finished")}</p> : null}
      </section>

      <section aria-labelledby="learned" className={styles.block}>
        <h2 id="learned">{t("project.learned")}</h2>
        <ul>
          {p.learned.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="challenge" className={`${styles.block} ${styles.challenge}`}>
        <h2 id="challenge">{t("project.challenge")}</h2>
        <p>{p.challenge}</p>
        <p className={styles.meta}>{t("project.challengeNote")}</p>
      </section>

      <nav className={styles.pager} aria-label={t("project.more")}>
        {next ? (
          <Link to={`${COLEGIO_PATHS.projects}/${next.id}`}>{t("project.next", { title: text(next.id).title })}</Link>
        ) : (
          <Link to={COLEGIO_PATHS.create}>{t("project.toCreate")}</Link>
        )}
        <Link to={COLEGIO_PATHS.glossary}>{t("project.glossary")}</Link>
      </nav>
    </article>
  );
}
