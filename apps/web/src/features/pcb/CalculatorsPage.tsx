import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router";
import { PCB_COURSE } from "@/domain/pcb/tutorials";
import { unitHref } from "@/features/theory/data";
import { TexMath } from "@/features/theory/TexMath";
import { Icon } from "@/ui/Icon";
import { type Calculator, CALCULATORS, safeCompute } from "./calculators";
import { dynamicT } from "./i18n";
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
          <li key={c.id} className={styles.card}>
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
          <Link to="/pcb">{t("home.kicker")}</Link>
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
  const raw: Record<string, string> = Object.fromEntries(
    calc.fields.map((f) => [f.id, params.get(f.id) ?? String(f.value)]),
  );
  const setField = (field: string, value: string) =>
    setParams(
      (p) => {
        p.set(field, value);
        return p;
      },
      { replace: true, preventScrollReset: true },
    );
  const result = safeCompute(calc, raw);
  const format = (v: number, digits: number) =>
    v === Number.POSITIVE_INFINITY ? "∞" : v.toLocaleString(i18n.language, { maximumFractionDigits: digits, minimumFractionDigits: digits });
  const id = `calc-${calc.id}`;
  return (
    <section className={`${styles.card} ${styles.calc}`} id={id} aria-labelledby={`${id}-title`}>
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
            {result.ok !== undefined ? (
              <div>
                <dt>{t("calc.verdict")}</dt>
                <dd className={styles.verdict} data-ok={result.ok}>
                  {t(`calc.${calc.id}.${result.ok ? "ok" : "fail"}`)}
                </dd>
              </div>
            ) : null}
          </>
        ) : (
          <div>
            <dt>{t("calc.invalid")}</dt>
          </div>
        )}
      </dl>
      <p className={styles.small}>
        <Link to={unitHref(PCB_COURSE, calc.unit)}>{t("calc.handbook")}</Link>
      </p>
    </section>
  );
}
