import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { ARMADOS, type Armado, colegioProject, COLEGIO_PROJECTS } from "@/content/colegio/projects";
import { VIDEO_IDS } from "@/content/videos";
import { useModuleText } from "@/features/integration/module-text";
import { catalog } from "@/platform/module-registry";
import { Icon } from "@/ui/Icon";
import { Switch } from "@/ui/Switch";
import { BackBar } from "@/ui/BackBar";
import styles from "./Colegio.module.css";
import { COLEGIO_PATHS } from "./nav";
import { useBenchSettings } from "./bench/class-settings";
import { useProjectText } from "./project-text";
import { groupKit, type TeacherMode, useTeacherMode } from "./teacher";
import { useColegioCode } from "./use-code";

// Etapa 24.4: «Para docentes». How to use FirmLab in class, the teacher's own learning path, a plan
// for each project (objectives, 45 and 90 minutes, questions, rubric, common mistakes), the shopping
// list, a space for the curriculum (left to the course team), and teacher mode, which shows the
// challenges' solutions. All of it is public: no personal data.

interface Plan {
  readonly objectives: readonly string[];
  readonly s45: string;
  readonly s90: string;
  readonly needs: string;
  readonly start: string;
  readonly questions: readonly string[];
  readonly rubric: readonly { criterion: string; levels: readonly string[] }[];
  readonly mistakes: readonly { problem: string; help: string }[];
  readonly solutionNote: string;
}

/** The videos for teachers: the first circuit, a sensor and a servo, and this page itself. */
const TEACHER_VIDEOS = VIDEO_IDS.filter((id) => /^v[234]-/.test(id));

const list = <T,>(v: unknown): readonly T[] => (Array.isArray(v) ? (v as T[]) : []);

export function TeachersPage() {
  const { t } = useTranslation("docentes");
  const tc = useTranslation("colegio").t;
  const th = useTranslation("home").t;
  const text = useProjectText();
  const moduleText = useModuleText();
  const mode = useTeacherMode();
  const items = list<{ title: string; text: string }>(t("class.items", { returnObjects: true }));
  const steps = list<{ minutes: number; text: string }>(t("path.steps", { returnObjects: true }));
  const total = steps.reduce((s, x) => s + x.minutes, 0);
  const name = (item: string) => (catalog.module(item) ? moduleText.name(item) : tc(`materials.${item}` as "materials.uno"));
  return (
    <section className={styles.page} aria-labelledby="teachers-title">
      <h1 id="teachers-title">{t("title")}</h1>
      <p className={styles.lead}>{t("lead")}</p>
      <nav aria-label={t("nav.label")} className={styles.pager}>
        {(["class", "path", "plans", "kit", "curriculum", "mode"] as const).map((k) => (
          <a key={k} href={`#t-${k}`} onClick={(e) => {
            e.preventDefault();
            document.getElementById(`t-${k}`)?.scrollIntoView();
          }}>
            {t(`nav.${k}`)}
          </a>
        ))}
      </nav>

      <section className={styles.block} aria-labelledby="t-class">
        <h2 id="t-class">{t("class.title")}</h2>
        {items.map((i) => (
          <div key={i.title}>
            <h3>{i.title}</h3>
            <p>{i.text}</p>
          </div>
        ))}
        {/* Etapa 28.1.9: the Colegio videos, on the front page (they play there with their captions). */}
        <p>{t("class.videos")}</p>
        <ul>
          {TEACHER_VIDEOS.map((id) => (
            <li key={id}>
              <Link to={`/inicio?video=${id}`}>{th(`portada.videos.items.${id}` as "portada.videos.title")}</Link>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.block} aria-labelledby="t-path">
        <h2 id="t-path">{t("path.title")}</h2>
        <p>{t("path.lead")}</p>
        <ol className={styles.steps}>
          {steps.map((s) => (
            <li key={s.text}>
              <strong>{t("path.minutes", { n: s.minutes })}</strong> {s.text}
            </li>
          ))}
        </ol>
        <p className={styles.meta}>{t("path.total", { n: total, hours: Math.round((total / 60) * 10) / 10 })}</p>
      </section>

      <section className={styles.block} aria-labelledby="t-plans">
        <h2 id="t-plans">{t("plans.title")}</h2>
        <p>{t("plans.lead")}</p>
        <ol className={styles.list}>
          {COLEGIO_PROJECTS.map((p, i) => (
            <li key={p.id}>
              <Link to={`${COLEGIO_PATHS.teachers}/${p.id}`} className={styles.item}>
                <span className={styles.kicker}>{tc("project.number", { n: i + 1, total: COLEGIO_PROJECTS.length })}</span>
                <span className={styles.itemTitle}>{text(p.id).title}</span>
                <span>{t("plans.open")}</span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <section className={styles.block} aria-labelledby="t-kit">
        <h2 id="t-kit">{t("kit.title")}</h2>
        <p>{t("kit.lead")}</p>
        <ul className={styles.materials}>
          {groupKit().map((m) => (
            <li key={m.item}>
              <span className={styles.qty}>{m.qty}×</span> {name(m.item)}
            </li>
          ))}
        </ul>
        <p className={styles.meta}>{t("kit.note")}</p>
        <p className={styles.meta}>{t("kit.usb")}</p>
        {/* Etapa 28B.5: the bench, how it is used in class and its 2D view. */}
        <h3>{t("kit.benchTitle")}</h3>
        <p>{t("kit.benchUse")}</p>
        <p>{t("kit.bench2d")}</p>
      </section>

      <section className={styles.block} aria-labelledby="t-curriculum">
        <h2 id="t-curriculum">{t("curriculum.title")}</h2>
        <p>{t("curriculum.lead")}</p>
        <p className={styles.challenge}>{t("curriculum.placeholder")}</p>
      </section>

      <section className={styles.block} aria-labelledby="t-mode">
        <h2 id="t-mode">{t("mode.title")}</h2>
        <p>{t("mode.lead")}</p>
        <ModeControl mode={mode} />
        <p className={styles.meta}>{t("mode.limits")}</p>
      </section>

      {mode.on ? <BenchClass /> : null}
    </section>
  );
}

/** Etapa 28.1.2: how each project's bench starts and whether «Build it for me» shows (teacher mode). */
function BenchClass() {
  const { t } = useTranslation("docentes");
  const text = useProjectText();
  const settings = useBenchSettings();
  return (
    <section className={styles.block} aria-labelledby="t-bench">
      <h2 id="t-bench">{t("benchClass.title")}</h2>
      <p>{t("benchClass.lead")}</p>
      <table className={styles.benchLevels}>
        <thead>
          <tr>
            <th scope="col">{t("benchClass.project")}</th>
            <th scope="col">{t("benchClass.start")}</th>
          </tr>
        </thead>
        <tbody>
          {COLEGIO_PROJECTS.map((p) => (
            <tr key={p.id}>
              <th scope="row">
                {p.id} · {text(p.id).title}
              </th>
              <td>
                <select aria-label={t("benchClass.startOf", { project: text(p.id).title })} value={settings.armado(p)} onChange={(e) => settings.setArmado(p.id, e.target.value === p.armado ? null : (e.target.value as Armado))}>
                  {ARMADOS.map((a) => (
                    <option key={a} value={a}>
                      {t(`benchClass.level.${a}`)}
                      {a === p.armado ? ` ${t("benchClass.default")}` : ""}
                    </option>
                  ))}
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {settings.courseFixed ? null : <Switch checked={settings.hidden} onChange={(on) => settings.setHidden(on)} label={t("benchClass.hide")} />}
      <p className={styles.meta}>{settings.courseFixed ? t("benchClass.courseFixed") : t("benchClass.hideNote")}</p>
    </section>
  );
}

function ModeControl({ mode }: { readonly mode: TeacherMode }) {
  const { t } = useTranslation("docentes");
  if (mode.kind === "login") return <p className={styles.note}>{mode.on ? t("mode.loginOn") : t("mode.loginOff")}</p>;
  return (
    <div className={styles.modeBox}>
      <Switch checked={mode.on} onChange={mode.set} label={t("mode.switch")} />
      <p role="note" className={styles.safety}>
        <Icon name="warning" size={18} /> {t("mode.warning")}
      </p>
    </div>
  );
}

export function PlanPage() {
  const { projectId } = useParams();
  const { t } = useTranslation("docentes");
  const tc = useTranslation("colegio").t;
  const text = useProjectText();
  const mode = useTeacherMode();
  const project = colegioProject(projectId);
  const solution = useColegioCode("solution", mode.on ? project?.id : undefined);
  if (!project) {
    return (
      <section className={styles.page}>
        <h1>{t("plan.notFound")}</h1>
        <Link to={COLEGIO_PATHS.teachers}>{t("plan.back")}</Link>
      </section>
    );
  }
  const plan = t(`projects.${project.id}` as "projects.COL-01", { returnObjects: true }) as unknown as Plan;
  const levels = list<string>(t("plan.levels", { returnObjects: true }));
  const p = text(project.id);
  const index = COLEGIO_PROJECTS.indexOf(project);
  return (
    <article className={styles.page} aria-labelledby="plan-title">
      <BackBar to={COLEGIO_PATHS.teachers} back={t("plan.back")} section={t("title")} current={p.title} />
      <header className={styles.projectHead}>
        <p className={styles.kicker}>{tc("project.number", { n: index + 1, total: COLEGIO_PROJECTS.length })}</p>
        <h1 id="plan-title">{p.title}</h1>
        <Link to={`${COLEGIO_PATHS.projects}/${project.id}`}>{t("plan.toProject")}</Link>
      </header>
      <section className={styles.block} aria-labelledby="p-obj">
        <h2 id="p-obj">{t("plan.objectives")}</h2>
        <ul>
          {list<string>(plan.objectives).map((o) => (
            <li key={o}>{o}</li>
          ))}
        </ul>
        <h3>{t("plan.s45")}</h3>
        <p>{plan.s45}</p>
        <h3>{t("plan.s90")}</h3>
        <p>{plan.s90}</p>
        <h3>{t("plan.needs")}</h3>
        <p>{plan.needs}</p>
        <h3>{t("plan.start")}</h3>
        <p>{plan.start}</p>
      </section>
      <section className={styles.block} aria-labelledby="p-q">
        <h2 id="p-q">{t("plan.questions")}</h2>
        <ul>
          {list<string>(plan.questions).map((q) => (
            <li key={q}>{q}</li>
          ))}
        </ul>
      </section>
      <section className={styles.block} aria-labelledby="p-r">
        <h2 id="p-r">{t("plan.rubric")}</h2>
        <div className={styles.tableWrap}>
          <table className={styles.rubric}>
            <thead>
              <tr>
                <th scope="col">{t("plan.criterion")}</th>
                {levels.map((l) => (
                  <th key={l} scope="col">
                    {l}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list<{ criterion: string; levels: readonly string[] }>(plan.rubric).map((r) => (
                <tr key={r.criterion}>
                  <th scope="row">{r.criterion}</th>
                  {r.levels.map((l) => (
                    <td key={l}>{l}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className={styles.block} aria-labelledby="p-m">
        <h2 id="p-m">{t("plan.mistakes")}</h2>
        <dl className={styles.glossary}>
          {list<{ problem: string; help: string }>(plan.mistakes).map((m) => (
            <div key={m.problem}>
              <dt>{m.problem}</dt>
              <dd>{m.help}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className={`${styles.block} ${styles.challenge}`} aria-labelledby="p-s">
        <h2 id="p-s">{t("plan.solution")}</h2>
        <p>
          <strong>{p.challenge}</strong>
        </p>
        {mode.on ? (
          <>
            <p>{plan.solutionNote}</p>
            <pre className={styles.solution} dir="ltr">
              <code>{solution ?? ""}</code>
            </pre>
          </>
        ) : (
          <p className={styles.note}>{t("plan.solutionHidden")}</p>
        )}
      </section>
    </article>
  );
}
