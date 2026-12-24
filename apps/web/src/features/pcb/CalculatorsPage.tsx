import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate, useNavigationType, useSearchParams } from "react-router";
import { PCB_COURSE } from "@/domain/pcb/tutorials";
import { unitHref } from "@/features/theory/data";
import { TexMath } from "@/features/theory/TexMath";
import { Icon, type IconName } from "@/ui/Icon";
import { type Calculator, CALCULATORS, safeCompute, type Verdict } from "./calculators";
import { dynamicT } from "./i18n";
import { TOPIC_ICON, topicStyle } from "./topics";

/** Etapa 15.2: each verdict's icon and the key of its explanation (calc.<id>.ok | warn | fail). */
const VERDICT: Readonly<Record<Verdict, { icon: IconName; text: string }>> = {
  ok: { icon: "check", text: "ok" },
  warn: { icon: "warning", text: "warn" },
  bad: { icon: "close", text: "fail" },
};
import styles from "./pcb.module.css";

/** #/pcb/calculators: the handbook's first-order budgets, one card each; every card opens its own page. */
export function CalculatorsPage() {
  const { t: typed } = useTranslation("pcb");
  const t = dynamicT(typed);
  return (
    <section className={styles.page} aria-labelledby="calc-title">
      <header className={styles.header}>
        <Crumbs />
        <h2 id="calc-title">{t("calc.title")}</h2>
        <p>{t("calc.intro")}</p>
      </header>
      <ul className={styles.calcList}>
        {CALCULATORS.map((c) => (
          <li key={c.id} className={`${styles.card} ${styles.calcItem}`} style={topicStyle(c.topic)}>
            <span className={styles.calcTopic}>
              <Icon name={TOPIC_ICON[c.topic]} size={14} /> {t(`library.groups.${c.topic}.title`)}
            </span>
            <h3>
              <Link to={`/pcb/calculators/${c.id}`}>{t(`calc.${c.id}.title`)}</Link>
            </h3>
            <p className={`${styles.small} ${styles.muted}`}>{t(`calc.${c.id}.intro`)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** PCB › Calculators (› this one): where you are, each level a way back. */
function Crumbs({ calc }: { calc?: Calculator }) {
  const { t: typed } = useTranslation("pcb");
  const t = dynamicT(typed);
  return (
    <nav aria-label={t("calc.breadcrumbs")} className={styles.crumbs}>
      <ol>
        <li>
          <Link to="/pcb">{t("home.crumb")}</Link>
        </li>
        <li>{calc ? <Link to="/pcb/calculators">{t("calc.title")}</Link> : <span aria-current="page">{t("calc.title")}</span>}</li>
        {calc ? (
          <li>
            <span aria-current="page">{t(`calc.${calc.id}.title`)}</span>
          </li>
        ) : null}
      </ol>
    </nav>
  );
}

/**
 * #/pcb/calculators/:calcId: one calculator on its own page, so the browser's Back returns to the
 * list. Its inputs live in the URL query (?current=2.5…): going back and forth keeps them, and a
 * copied link opens with the same numbers. The other calculators are one pick away.
 */
export function CalculatorPage({ calc }: { calc: Calculator }) {
  const { t: typed } = useTranslation("pcb");
  const t = dynamicT(typed);
  const navigate = useNavigate();
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link to="/pcb/calculators" className={styles.backLink}>
          <Icon name="back" size={16} /> {t("calc.all")}
        </Link>
        <Crumbs calc={calc} />
      </header>
      <div className={styles.calcLayout}>
        <nav aria-label={t("calc.others")} className={styles.calcSide}>
          <ul>
            {CALCULATORS.map((c) => (
              <li key={c.id}>
                <Link to={`/pcb/calculators/${c.id}`} aria-current={c.id === calc.id ? "page" : undefined}>
                  {t(`calc.${c.id}.title`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <label className={styles.calcPick}>
          <span>{t("calc.others")}</span>
          <select value={calc.id} onChange={(e) => void navigate(`/pcb/calculators/${e.target.value}`)}>
            {CALCULATORS.map((c) => (
              <option key={c.id} value={c.id}>
                {t(`calc.${c.id}.title`)}
              </option>
            ))}
          </select>
        </label>
        <CalculatorCard key={calc.id} calc={calc} />
      </div>
    </div>
  );
}

function CalculatorCard({ calc }: { calc: Calculator }) {
  const { t: typed, i18n } = useTranslation("pcb");
  const t = dynamicT(typed);
  const [params, setParams] = useSearchParams();
  // The URL lands after the keystroke, later still on a busy computer: a box that showed only the URL
  // put the old number back meanwhile, and clearing 2.5 to type 5 gave 2.55 (C2.1). What was typed
  // counts until the URL says the same, or until the reader goes to another address.
  const [typedIn, setTypedIn] = useState<Readonly<Record<string, string>>>({});
  const { key } = useLocation();
  const byTyping = useNavigationType() === "REPLACE";
  const [landed, setLanded] = useState(key);
  if (key !== landed) {
    setLanded(key);
    if (!byTyping || Object.entries(typedIn).every(([field, value]) => params.get(field) === value)) setTypedIn({});
  }
  const raw: Record<string, string> = Object.fromEntries(
    calc.fields.map((f) => [f.id, typedIn[f.id] ?? params.get(f.id) ?? String(f.value)]),
  );
  const setField = (field: string, value: string) => {
    const next = { ...typedIn, [field]: value };
    setTypedIn(next);
    setParams(
      (p) => {
        for (const [name, text] of Object.entries(next)) p.set(name, text);
        return p;
      },
      { replace: true, preventScrollReset: true },
    );
  };
  const result = safeCompute(calc, raw);
  const format = (v: number, digits: number) =>
    v === Number.POSITIVE_INFINITY ? "∞" : v.toLocaleString(i18n.language, { maximumFractionDigits: digits, minimumFractionDigits: digits });
  const id = `calc-${calc.id}`;
  return (
    <section className={`${styles.card} ${styles.calc}`} id={id} aria-labelledby={`${id}-title`} style={topicStyle(calc.topic)}>
      <span className={styles.calcTopic}>
        <Icon name={TOPIC_ICON[calc.topic]} size={14} /> {t(`library.groups.${calc.topic}.title`)}
      </span>
      <h2 id={`${id}-title`}>{t(`calc.${calc.id}.title`)}</h2>
      <p className={`${styles.small} ${styles.muted}`}>{t(`calc.${calc.id}.intro`)}</p>
      <div className={styles.formula}>
        <TexMath tex={calc.tex} display />
      </div>
      <div className={styles.fields}>
        {calc.fields.map((f) => {
          const value = raw[f.id] ?? "";
          const n = Number(value.replace(",", "."));
          const invalid = !Number.isFinite(n) || value.trim() === "" || (f.min !== undefined && n < f.min);
          return (
            <label key={f.id} className={styles.field}>
              <span>
                {t(`calc.${calc.id}.fields.${f.id}`)} ({f.unit})
              </span>
              <input
                inputMode="decimal"
                value={value}
                aria-invalid={invalid}
                onChange={(e) => setField(f.id, e.target.value)}
              />
            </label>
          );
        })}
      </div>
      <dl className={styles.results} aria-live="polite">
        {result ? (
          <>
            {result.rows.map((r) => (
              <div key={r.id}>
                <dt>{t(`calc.${calc.id}.results.${r.id}`)}</dt>
                <dd>
                  {format(r.value, r.digits)} {r.unit}
                </dd>
              </div>
            ))}

          </>
        ) : (
          <div>
            <dt>{t("calc.invalid")}</dt>
          </div>
        )}
      </dl>
      {result?.verdict ? (
        // Etapa 15.2: the verdict as a card in its state's colour, with an icon and its name, never colour alone.
        <div className={styles.verdictCard} data-verdict={result.verdict} role="status">
          <Icon name={VERDICT[result.verdict].icon} size={22} stroke={2.2} />
          <div>
            <p className={styles.verdictName}>{t(`calc.status.${result.verdict}`)}</p>
            <p>{t(`calc.${calc.id}.${VERDICT[result.verdict].text}`)}</p>
          </div>
        </div>
      ) : null}
      <p className={styles.small}>
        <Link to={unitHref(PCB_COURSE, calc.unit)}>{t("calc.handbook")}</Link>
      </p>
    </section>
  );
}
