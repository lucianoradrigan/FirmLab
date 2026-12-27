import type { FaultCase, FaultCases, FaultViews } from "@firmlab/pack-schema/fault-cases";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { PCB_COURSE } from "@/domain/pcb/tutorials";
import { unitHref } from "@/features/theory/data";
import { useLocale } from "@/i18n/use-locale";
import { Button } from "@/ui/Button";
import { Icon } from "@/ui/Icon";
import { FAULTS_ID, faultCasesQuery } from "./fault-cases";
import { PcbCrumbs } from "./PcbCrumbs";
import { StepPicture } from "./StepPicture";
import { faultsFound, useFaultsFound } from "./ticks-store";
import { viewUrl } from "./visual-tutorials";
import styles from "./faults.module.css";

/** #/pcb/faults (P8.6): a board with one fault, a question, and the corrected board. ?case=m04 opens one. */
export function FaultsPage() {
  const { t } = useTranslation("pcb");
  const lang = useLocale() === "es" ? "es" : "en";
  const { data } = useSuspenseQuery(faultCasesQuery);
  const { spec, views } = data;
  const [params, setParams] = useSearchParams();
  const found = useFaultsFound();
  const top = useRef<HTMLElement>(null);
  const moved = useRef(false);
  const keys = Object.keys(spec.cases);
  const asked = params.get("case");
  const current = asked && asked in spec.cases ? asked : (keys[0] ?? "");
  const item = spec.cases[current];
  const at = keys.indexOf(current);
  const go = (key: string) => {
    moved.current = true;
    setParams({ case: key }, { preventScrollReset: true });
  };
  // After choosing another one, the keyboard and the page go to it.
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    top.current?.focus();
    top.current?.scrollIntoView({ block: "start" });
  }, [current]);
  const before = keys[at - 1];
  const after = keys[at + 1];
  return (
    <div className={styles.page}>
      <PcbCrumbs trail={[{ label: t("faults.title") }]} />
      <header>
        <h2>{t("faults.title")}</h2>
        <p>{t("faults.intro")}</p>
        <p className={styles.count}>{t("faults.found", { done: keys.filter((k) => found[k]).length, total: keys.length })}</p>
      </header>
      <div className={styles.lists}>
        {(["m", "c"] as const).map((kind) => (
          <nav key={kind} aria-label={t(kind === "m" ? "faults.modes" : "faults.cases")}>
            <h3>{t(kind === "m" ? "faults.modes" : "faults.cases")}</h3>
            <ol>
              {keys
                .filter((k) => k.startsWith(kind))
                .map((k, i) => (
                  <li key={k}>
                    <button
                      type="button"
                      aria-current={k === current ? "true" : undefined}
                      aria-label={`${i + 1}. ${spec.cases[k]?.title[lang]}${found[k] ? `, ${t("faults.isFound")}` : ""}`}
                      title={spec.cases[k]?.title[lang]}
                      onClick={() => go(k)}
                    >
                      {i + 1}
                      {found[k] ? <Icon name="check" size={14} stroke={2.4} /> : null}
                    </button>
                  </li>
                ))}
            </ol>
          </nav>
        ))}
      </div>
      {item ? (
        <section className={styles.case} ref={top} tabIndex={-1} aria-labelledby="fault-title">
          <h3 id="fault-title">
            {Number(current.slice(1))}. {item.title[lang]}
          </h3>
          <Case key={current} id={current} item={item} spec={spec} views={views} />
          <div className={styles.around}>
            {before ? <Button onClick={() => go(before)}>{t("faults.previous")}</Button> : <span />}
            {after ? <Button onClick={() => go(after)}>{t("faults.next")}</Button> : null}
          </div>
        </section>
      ) : null}
      <p className={styles.note}>{t("faults.teaching")}</p>
    </div>
  );
}

function Case({ id, item, spec, views }: { id: string; item: FaultCase; spec: FaultCases; views: FaultViews }) {
  const { t } = useTranslation("pcb");
  const lang = useLocale() === "es" ? "es" : "en";
  const [tried, setTried] = useState<readonly number[]>([]);
  const [shown, setShown] = useState(false);
  const right = tried.includes(item.answer);
  const open = right || shown;
  const last = tried.at(-1);
  const pictures = views.cases[id];
  const wrong = views.states[`${id}-wrong`];
  const fixed = views.states[`${id}-right`];
  const notices = wrong?.drc ?? 0;
  const choose = (i: number) => {
    setTried([...tried, i]);
    if (i === item.answer) faultsFound.set((prev) => ({ ...prev, [id]: true }));
  };
  const size = (bytes: number) => Math.max(1, Math.round(bytes / 1024));
  return (
    <>
      <p className={styles.ask}>{item.ask[lang]}</p>
      {spec.states[`${id}-wrong`]?.unrouted ? <p className={styles.note}>{t("faults.unrouted")}</p> : null}
      {open ? (
        // The button that had the focus is gone: the verdict takes it, and a reader hears it.
        <p className={styles.verdict} tabIndex={-1} ref={(el) => el?.focus()}>
          <strong>{t(right ? "faults.yes" : "faults.shown")}</strong> {item.options[item.answer]?.[lang]}.
        </p>
      ) : null}
      <div className={styles.work}>
        {pictures ? (
          <div>
            {open ? <h4>{t("faults.wrongBoard")}</h4> : null}
            <StepPicture id={FAULTS_ID} picture={item.wrong} views={pictures.wrong} unmarked={!open} />
          </div>
        ) : null}
        {open && pictures ? (
          <div>
            <h4>{t("faults.rightBoard")}</h4>
            <StepPicture id={FAULTS_ID} picture={item.right} views={pictures.right} />
          </div>
        ) : null}
        {open ? null : (
          <div className={styles.answers}>
            <div role="group" aria-label={t("faults.options")} className={styles.options}>
              {item.options.map((o, i) => {
                const out = tried.includes(i);
                return (
                  <button key={i} type="button" aria-disabled={out} onClick={() => (out ? undefined : choose(i))}>
                    {out ? <Icon name="close" size={18} stroke={2.4} /> : <span className={styles.letter}>{"ABC"[i]}</span>}
                    <span>{o[lang]}</span>
                  </button>
                );
              })}
            </div>
            <div role="status" className={styles.said}>
              {last !== undefined ? (
                <p>
                  <strong>{t("faults.no")}</strong> {item.hint[lang]}
                </p>
              ) : null}
            </div>
            <Button onClick={() => setShown(true)}>{t("faults.show")}</Button>
          </div>
        )}
      </div>
      {open ? (
        <>
          <div className={styles.outcome}>
            <section>
              <h4>{t("faults.why")}</h4>
              <p>{item.why[lang]}</p>
            </section>
            <section>
              <h4>{t("faults.check")}</h4>
              <p>{item.check[lang]}</p>
            </section>
          </div>
          <p className={styles.kicad}>
            <Icon name={notices ? "check" : "info"} size={18} />
            <span>{notices ? t("faults.kicadFound", { count: notices, version: views.kicad }) : t("faults.kicadSilent", { version: views.kicad })}</span>
          </p>
          <ul className={styles.links}>
            {wrong ? (
              <li>
                <a href={viewUrl(FAULTS_ID, wrong.zip)} download={wrong.zip}>
                  {t("faults.openWrong", { size: size(wrong.bytes) })}
                </a>
              </li>
            ) : null}
            {fixed ? (
              <li>
                <a href={viewUrl(FAULTS_ID, fixed.zip)} download={fixed.zip}>
                  {t("faults.openRight", { size: size(fixed.bytes) })}
                </a>
              </li>
            ) : null}
            <li>
              <Link to={unitHref(PCB_COURSE, item.unit)}>{t("faults.handbook")}</Link>
            </li>
          </ul>
        </>
      ) : null}
    </>
  );
}
