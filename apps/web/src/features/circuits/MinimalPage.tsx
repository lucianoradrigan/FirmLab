import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import {
  bootOf,
  type ChoiceId,
  CHOICES,
  type Design,
  EMPTY,
  type Finding,
  minimalCircuit,
  NODE_SENSORS,
  parseDesign,
  type Press,
  RECOMMENDED,
  review,
  SOURCES,
  STEPS,
  VARIANT_PARTS,
} from "@/domain/circuit/minimal";
import page from "@/features/chip/pages/page.module.css";
import { MODULES } from "@/platform/module-registry";
import { BackBar } from "@/ui/BackBar";
import { ChoiceGroup } from "@/ui/ChoiceGroup";
import { Icon } from "@/ui/Icon";
import { BootChart } from "./BootChart";
import { CircuitSheet } from "./CircuitSheet";
import styles from "./Circuits.module.css";
import { dynamicT } from "./i18n";

/** The node's sensors, as chips (P4.5). */
const SENSORS = NODE_SENSORS.flatMap((id) => MODULES.get(id) ?? []);
const same = (a: Design, b: Design) => (Object.keys(CHOICES) as ChoiceId[]).every((k) => a[k] === b[k]);

/**
 * #/circuits/minimal: the bare ESP32-S3-WROOM-1 and what it needs, one choice at a time. The choices
 * live in the address, so a link opens the same circuit and Back undoes one.
 */
export function MinimalPage() {
  const { t: typed } = useTranslation("circuits");
  const t = dynamicT(typed);
  const [params, setParams] = useSearchParams();
  const design = parseDesign(Object.fromEntries(params));
  const [press, setPress] = useState<Press>("nothing");
  const [node, setNode] = useState<"minimal" | "node">("minimal");
  const set = (next: Design) => {
    const q = new URLSearchParams(params);
    for (const k of Object.keys(CHOICES) as ChoiceId[]) {
      if (next[k] === EMPTY[k]) q.delete(k);
      else q.set(k, next[k]);
    }
    setParams(q, { replace: false, preventScrollReset: true });
  };
  const findings = review(design);
  const errors = findings.filter((f) => f.level === "error").length;
  const warnings = findings.length - errors;
  const sources = [...new Set(findings.map((f) => f.source)), ...(Object.keys(SOURCES) as (keyof typeof SOURCES)[])].filter((s, i, all) => all.indexOf(s) === i);
  return (
    <div className={page.page}>
      <div className={page.tight}>
        <BackBar to="/circuits" back={t("minimal.crumb")} section={t("minimal.crumb")} current={t("minimal.title")} />
        <header className={page.hero}>
          <p className={page.kicker}>{t("minimal.kicker")}</p>
          <h1 className={page.title}>{t("minimal.title")}</h1>
          <p className={page.lead}>{t("minimal.lead")}</p>
          <p>
            <Link to="/boards/esp32-s3-wroom-1">{t("minimal.board")} →</Link>
          </p>
        </header>
      </div>

      <div className={styles.start}>
        <span>{t("minimal.start")}</span>
        <button type="button" aria-pressed={same(design, EMPTY)} onClick={() => set(EMPTY)}>
          {t("minimal.empty")}
        </button>
        <button type="button" aria-pressed={same(design, RECOMMENDED)} onClick={() => set(RECOMMENDED)}>
          {t("minimal.recommended")}
        </button>
        <p className={styles.summary} role="status" data-level={errors ? "error" : warnings ? "warning" : "ok"}>
          <Icon name={errors ? "close" : warnings ? "warning" : "check"} size={18} />
          {findings.length === 0 ? t("minimal.summary.done") : [errors ? t("minimal.summary.errors", { count: errors }) : t("minimal.summary.none"), ...(warnings ? [t("minimal.summary.warnings", { count: warnings })] : [])].join(" · ")}
        </p>
      </div>

      <ol className={styles.steps}>
        {STEPS.map((s) => {
          const mine = findings.filter((f) => f.step === s.id);
          return (
            <li key={s.id}>
              <section aria-labelledby={`step-${s.id}`}>
                <h2 id={`step-${s.id}`}>{t(`minimal.steps.${s.id}.title`)}</h2>
                <p className={page.note}>{t(`minimal.steps.${s.id}.text`)}</p>
                <div className={styles.step}>
                  <div className={styles.choices}>
                    {s.choices.map((c) => (
                      <div key={c} className={styles.choice}>
                        <span>{t(`minimal.choices.${c}.label`)}</span>
                        <ChoiceGroup label={t(`minimal.choices.${c}.label`)} choices={(CHOICES[c] as readonly string[]).map((o) => ({ key: o, label: t(`minimal.choices.${c}.options.${o}`) }))} value={design[c]} onChange={(o) => set({ ...design, [c]: o } as Design)} />
                        {c === "variant" ? <small>{t("minimal.parts", { list: VARIANT_PARTS[design.variant] })}</small> : null}
                      </div>
                    ))}
                  </div>
                  <Findings list={mine} />
                </div>
              </section>
            </li>
          );
        })}
      </ol>

      <section aria-labelledby="boot" className={page.tight}>
        <h2 id="boot" className={page.h2}>
          {t("minimal.boot.title")}
        </h2>
        <p>{t("minimal.boot.text")}</p>
        <ChoiceGroup label={t("minimal.boot.press")} choices={(["nothing", "boot", "bootReset"] as const).map((k) => ({ key: k, label: t(`minimal.boot.presses.${k}`) }))} value={press} onChange={setPress} />
        {(press !== "nothing" && design.boot === "none") || (press === "bootReset" && design.reset === "none") ? <p className={page.note}>{t("minimal.boot.needsButton")}</p> : null}
        <BootChart run={bootOf(design, press)} />
        <p className={page.note}>{t("minimal.boot.ideal")}</p>
      </section>

      <section aria-labelledby="sheet" className={page.tight}>
        <h2 id="sheet" className={page.h2}>
          {t("minimal.sheet.title")}
        </h2>
        <p>{t("minimal.sheet.text")}</p>
        <ChoiceGroup label={t("minimal.sheet.which")} choices={(["minimal", "node"] as const).map((k) => ({ key: k, label: t(`minimal.sheet.${k}`) }))} value={node} onChange={setNode} />
        {errors ? (
          <p className={styles.summary} data-level="error">
            <Icon name="warning" size={18} />
            {t("minimal.sheet.unfinished")}
          </p>
        ) : null}
        <CircuitSheet circuit={minimalCircuit(design, node === "node" ? SENSORS : [])} />
        <p className={page.note}>{t("minimal.review")}</p>
      </section>

      <section aria-labelledby="sources" className={page.tight}>
        <h2 id="sources" className={page.h2}>
          {t("minimal.sources")}
        </h2>
        <ul className={styles.sources}>
          {sources.map((s) => (
            <li key={s}>
              <a href={SOURCES[s].url} target="_blank" rel="noopener noreferrer">
                {SOURCES[s].title}
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Findings({ list }: { readonly list: readonly Finding[] }) {
  const { t: typed } = useTranslation("circuits");
  const t = dynamicT(typed);
  if (!list.length)
    return (
      <p className={styles.clean}>
        <Icon name="check" size={16} /> {t("minimal.clean")}
      </p>
    );
  return (
    <ul className={styles.findings}>
      {list.map((f) => (
        <li key={f.id} data-level={f.level}>
          <p className={styles.level}>
            <Icon name={f.level === "error" ? "close" : "warning"} size={14} /> {t(`minimal.level.${f.level}`)}
          </p>
          <h3>{t(`minimal.findings.${f.id}.title`)}</h3>
          <p>{t(`minimal.findings.${f.id}.text`, { ...f.values })}</p>
          <p className={styles.source}>
            <a href={SOURCES[f.source].url} target="_blank" rel="noopener noreferrer">
              {t("minimal.source", { title: SOURCES[f.source].title })}
            </a>
          </p>
        </li>
      ))}
    </ul>
  );
}
