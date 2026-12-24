import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { COLEGIO_PARTS, colegioProject, projectHex, projectsUsing } from "@/content/colegio/projects";
import { PartArt } from "@/features/parts/PartArt";
import { useModuleText } from "@/features/integration/module-text";
import { catalog } from "@/platform/module-registry";
import { exampleHex } from "@/platform/part-examples";
import { Icon } from "@/ui/Icon";
import { arduinoPin } from "./arduino-pins";
import type { BenchPart } from "./bench/bench-logic";
import { ColegioBench } from "./bench/ColegioBench";
import { BackBar } from "@/ui/BackBar";
import styles from "./Colegio.module.css";
import { COLEGIO_PATHS } from "./nav";
import { powerTexts } from "./power";
import { useProjectNumber, useProjectText } from "./project-text";
import { useColegioCode } from "./use-code";

// Etapa 24.3: the parts in Colegio. The same parts as Universidad's pages (packs/components, marked
// nivel "ambos"), with Colegio's own short texts (colegio.json, parts.<id>), only the Uno, only
// Arduino, and «Pruébalo» running the first project that uses the part.

type PartText = { readonly what: string; readonly how: string; readonly care: readonly string[] };

function usePartText(): (id: string) => PartText {
  const { t } = useTranslation("colegio");
  return (id) => {
    const v = t(`parts.${id}` as "parts.led", { returnObjects: true }) as unknown;
    const o = (v && typeof v === "object" ? v : {}) as Partial<PartText>;
    return { what: o.what ?? "", how: o.how ?? "", care: o.care ?? [] };
  };
}

export function PartsPage() {
  const { t } = useTranslation("colegio");
  const moduleText = useModuleText();
  const text = usePartText();
  return (
    <section className={styles.page} aria-labelledby="parts-title">
      <h1 id="parts-title">{t("partsPage.title")}</h1>
      <p className={styles.lead}>{t("partsPage.lead")}</p>
      <ul className={styles.list}>
        {COLEGIO_PARTS.map((id) => {
          const module = catalog.module(id);
          if (!module) return null;
          return (
            <li key={id}>
              <Link to={`${COLEGIO_PATHS.parts}/${id}`} className={styles.item}>
                <PartArt module={module} size={96} />
                <span className={styles.itemTitle}>{moduleText.name(id)}</span>
                <span>{text(id).what}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function ColegioPartPage() {
  const { partId } = useParams();
  const { t } = useTranslation("colegio");
  const moduleText = useModuleText();
  const text = usePartText();
  const projectText = useProjectText();
  const number = useProjectNumber();
  const id = COLEGIO_PARTS.find((p) => p === partId);
  const module = id ? catalog.module(id) : undefined;
  const used = id ? projectsUsing(id) : [];
  const first = colegioProject(used[0]);
  const part: BenchPart | undefined = first?.parts.find((p) => p.module === id);
  const code = useColegioCode(first ? "project" : "example", first ? first.id : id);

  if (!id || !module) {
    return (
      <section className={styles.page}>
        <h1>{t("partsPage.notFound")}</h1>
        <Link to={COLEGIO_PATHS.parts}>{t("partsPage.back")}</Link>
      </section>
    );
  }
  const name = moduleText.name(id);
  const p = text(id);
  // Without a project (the active buzzer), its Uno example from the part pages, on D8.
  const parts: readonly BenchPart[] = first ? first.parts : [{ id: "part", module: id, pins: { IN: "PB0" } }];
  const hex = first ? projectHex(first.id) : exampleHex(id);
  const pins = part?.pins ?? parts[0]?.pins ?? {};

  return (
    <article className={styles.page} aria-labelledby="part-title">
      <BackBar to={COLEGIO_PATHS.parts} back={t("partsPage.back")} section={t("partsPage.title")} current={name} />
      <header className={styles.partHead}>
        <PartArt module={module} size={160} />
        <div>
          <h1 id="part-title">{name}</h1>
          <p className={styles.lead}>{p.what}</p>
        </div>
      </header>
      <section className={styles.block} aria-labelledby="how">
        <h2 id="how">{t("partsPage.how")}</h2>
        <p>{p.how}</p>
      </section>
      <section className={styles.block} aria-labelledby="connect">
        <h2 id="connect">{t("partsPage.connect")}</h2>
        <table className={styles.table}>
          <caption className={styles.meta}>{t("partsPage.connectCaption", { name })}</caption>
          <thead>
            <tr>
              <th scope="col">{t("partsPage.leg")}</th>
              <th scope="col">{t("partsPage.pin")}</th>
            </tr>
          </thead>
          <tbody>
            {module.signals.map((s) => (
              <tr key={s.name}>
                <th scope="row">{t(`partsPage.signals.${s.name}` as "partsPage.signals.ANODE", { defaultValue: s.name })}</th>
                <td>{pins[s.name] ? t("partsPage.pinName", { pin: arduinoPin(pins[s.name] ?? "") }) : "—"}</td>
              </tr>
            ))}
            {module.source ? (
              <>
                <tr>
                  <th scope="row">{t("partsPage.source.minus")}</th>
                  <td>{t("partsPage.source.minusTo")}</td>
                </tr>
                <tr>
                  <th scope="row">{t("partsPage.source.plus")}</th>
                  <td>{t("partsPage.source.plusTo")}</td>
                </tr>
              </>
            ) : null}
          </tbody>
        </table>
      </section>
      <aside className={styles.safety} aria-label={t("project.safety")}>
        <h3>
          <Icon name="warning" size={18} /> {t("project.safety")}
        </h3>
        <ul>
          {powerTexts([id]).map((k) => (
            <li key={k}>{t(`power.${k}`)}</li>
          ))}
          {p.care.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </aside>
      <section className={styles.block} aria-labelledby="try">
        <h2 id="try">{t("partsPage.try")}</h2>
        {first ? <p>{t("partsPage.tryProject", { title: projectText(first.id).title })}</p> : <p>{t("partsPage.tryExample")}</p>}
        <ColegioBench key={id} lab={first?.id ?? `PART-${id}`} parts={parts} code={code} hex={hex} compiles={first !== undefined} baud={first ? 9600 : 115200} />
      </section>
      {used.length > 0 && (
        <section className={styles.block} aria-labelledby="used">
          <h2 id="used">{t("partsPage.used")}</h2>
          <ul>
            {used.map((u) => (
              <li key={u}>
                <Link to={`${COLEGIO_PATHS.projects}/${u}`}>
                  {number(u)}: {projectText(u).title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
