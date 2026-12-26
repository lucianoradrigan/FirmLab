import type { ModulePack } from "@firmlab/pack-schema/module";
import { visibleIn } from "@firmlab/pack-schema/nivel";
import type { Framework } from "@firmlab/pack-schema/variants";
import { useQuery } from "@tanstack/react-query";
import { useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { OBJECT_LABS } from "@/content/object-labs";
import type { Board } from "@/domain/board";
import { connectionOf, PAGE_BOARDS } from "@/domain/parts/pins";
import { blockOf } from "@/domain/power/blocks";
import { layoutSchematic } from "@/domain/schematic/layout";
import { buildNetlist } from "@/domain/schematic/netlist";
import { schematicSvg } from "@/domain/schematic/svg";
import { useModuleText } from "@/features/integration/module-text";
import { getBoard } from "@/platform/board-registry";
import { catalog, isUserPart } from "@/platform/module-registry";
import { DeletePartButton } from "@/features/part-kit/DeletePartButton";
import { EXAMPLE_BOARD, exampleFrameworks, loadExample } from "@/platform/part-examples";
import { BackBar } from "@/ui/BackBar";
import { ChipNeeds, type Form, FormPicker } from "./ChipForm";
import { PartArt } from "./PartArt";
import styles from "./PartPage.module.css";
import { PartTryIt } from "./PartTryIt";

// Etapa 23.3: a part's page. Five tabs: what it is, how it connects on each board (with its mini
// schematic, from the projects' engine of Etapa 20.5), its code in each framework, its datasheet
// facts with their source, and «Pruébalo», the example running in this browser.

const TABS = ["about", "connect", "code", "specs", "try"] as const;
type Tab = (typeof TABS)[number];

type Lang = "en" | "es";

export function PartPage({ module }: { readonly module: ModulePack }) {
  const { t, i18n } = useTranslation("parts");
  const text = useModuleText();
  const lang: Lang = i18n.language.startsWith("es") ? "es" : "en";
  const id = useId();
  // The tab is in the address (?tab=try), so a link from a lab or a project opens the right one.
  const [search, setSearch] = useSearchParams();
  const tab: Tab = TABS.find((x) => x === search.get("tab")) ?? "about";
  const name = text.name(module.id);
  const block = blockOf(module.id);
  const { t: circuits } = useTranslation("circuits");
  const pick = (next: Tab) =>
    setSearch(
      (prev) => {
        const out = new URLSearchParams(prev);
        out.set("tab", next);
        return out;
      },
      { replace: true },
    );
  return (
    <article className={styles.page} aria-labelledby={`${id}-title`}>
      <BackBar to="/parts" back={t("catalog.all")} section={t("catalog.title")} current={name} />
      <header className={styles.head}>
        <PartArt module={module} />
        <div>
          <h2 id={`${id}-title`}>{name}</h2>
          <p>{text.description(module.id)}</p>
          {block && (
            <p>
              <Link to={`/circuits/power/${block}`}>{t("powerBlock", { block: circuits(`power.${block}.title`) })}</Link>
              <br />
              <small>{circuits("power.review")}</small>
            </p>
          )}
          <ul className={styles.facts}>
            <li>{t(`kind.${module.kind}`)}</li>
            {module.source ? null : <li>{t(`bus.${module.bus}`)}</li>}
            {module.source && <li>{`${num(module.source.volts, lang)} V`}</li>}
            {module.supply && <li>{t("specs.supplyShort", { min: num(module.supply.min, lang), max: num(module.supply.max, lang) })}</li>}
          </ul>
        </div>
      </header>
      {isUserPart(module.id) && (
        <aside className={styles.note}>
          {t("page.addedNote")} <DeletePartButton id={module.id} name={name} />
        </aside>
      )}
      {module.safety && <Safety module={module} lang={lang} />}
      <div role="tablist" aria-label={t("page.tabs", { name })} className={styles.tabs}>
        {TABS.map((which) => (
          <button
            key={which}
            type="button"
            role="tab"
            id={`${id}-${which}`}
            aria-selected={tab === which}
            aria-controls={`${id}-panel`}
            tabIndex={tab === which ? 0 : -1}
            onClick={() => pick(which)}
            onKeyDown={(e) => {
              const i = TABS.indexOf(which);
              const next = e.key === "ArrowRight" ? TABS[(i + 1) % TABS.length] : e.key === "ArrowLeft" ? TABS[(i - 1 + TABS.length) % TABS.length] : undefined;
              if (next) {
                pick(next);
                document.getElementById(`${id}-${next}`)?.focus();
              }
            }}
          >
            {t(`tab.${which}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`} className={styles.panel}>
        {tab === "about" && <About module={module} name={name} lang={lang} />}
        {tab === "connect" && <Connect module={module} name={name} lang={lang} />}
        {tab === "code" && <Code module={module} />}
        {tab === "specs" && <Specs module={module} lang={lang} />}
        {tab === "try" && <PartTryIt module={module} name={name} />}
      </div>
    </article>
  );
}

const num = (v: number, lang: Lang) => (lang === "es" ? String(v).replace(".", ",") : String(v));

function Safety({ module, lang }: { readonly module: ModulePack; readonly lang: Lang }) {
  const { t } = useTranslation("parts");
  return (
    <aside className={styles.safety} aria-label={t("safety.title")}>
      <h3>{t("safety.title")}</h3>
      <ul>
        {module.safety?.map((s) => (
          <li key={s.en}>{s[lang]}</li>
        ))}
      </ul>
    </aside>
  );
}

function About({ module, name, lang }: { readonly module: ModulePack; readonly name: string; readonly lang: Lang }) {
  const { t } = useTranslation("parts");
  const text = useModuleText();
  // The parts of Etapa 23 have three paragraphs of their own (parts:about.<id>); the rest, from their bus.
  const plain = t as unknown as (key: string, options: Readonly<Record<string, unknown>>) => unknown;
  // Etapa 23.6: the project labs that wire it.
  const usedIn = Object.entries(OBJECT_LABS)
    .filter(([, lab]) => lab.parts.some((p) => p.module === module.id))
    .map(([id]) => id);
  const own = plain(`about.${module.id}`, { returnObjects: true, defaultValue: [] });
  const paragraphs = Array.isArray(own) && own.length > 0
    ? (own as string[])
    : [
        t("about.generic.what", { name, description: text.description(module.id) }),
        t(`about.generic.bus.${module.bus}`),
        module.simulation.engines.length > 0 ? t("about.generic.sim", { n: module.simulation.engines.length }) : t("about.generic.noSim"),
      ];
  return (
    <div className={styles.about}>
      <div className={styles.aboutText}>
        {paragraphs.map((p) => (
          <p key={p}>{p}</p>
        ))}
        {module.onboard?.map((o) => (
          <p key={o.point} className={styles.onboard}>
            {o.how[lang]}{" "}
            <Link to={`/boards/${o.board}`}>{t("about.onboardLink", { board: getBoard(o.board)?.display.short ?? o.board })}</Link>
          </p>
        ))}
        {usedIn.length > 0 && (
          <p>
            {t("about.usedIn")}{" "}
            {usedIn.map((lab, i) => (
              <span key={lab}>
                {i > 0 ? ", " : ""}
                <Link to={`/lessons/${lab}`}>{t(`objects.labs.${lab}` as "objects.labs.OBJ-01", { defaultValue: lab })}</Link>
              </span>
            ))}
          </p>
        )}
      </div>
      <PartArt module={module} size={200} />
    </div>
  );
}

function Connect({ module, name, lang }: { readonly module: ModulePack; readonly name: string; readonly lang: Lang }) {
  const { t } = useTranslation("parts");
  // Línea T, T2b.3: a battery holder goes to no pin.
  const source = module.source !== undefined;
  const boards = PAGE_BOARDS.map((b) => getBoard(b)).filter((b): b is Board => b !== undefined);
  const [boardId, setBoardId] = useState<string>(boards[0]?.id ?? "");
  const [form, setForm] = useState<Form>("breakout");
  const chip = module.forms?.chip;
  const board = boards.find((b) => b.id === boardId) ?? boards[0];
  if (source)
    return (
      <>
        {module.load && <p className={styles.alert}>{module.load.why[lang]}</p>}
        <p className={styles.note}>{t(blockOf(module.id) ? "connect.power" : "connect.source")}</p>
      </>
    );
  if (!board) return null;
  const conn = connectionOf(module, board, catalog.mcu(board.mcu));
  const logic = board.logicVolts ?? 5;
  const needsDivider = module.drives !== undefined && module.drives > logic;
  const lowHigh = module.inputHigh && module.inputHigh.ratio * module.inputHigh.supply > logic;
  return (
    <div className={styles.connect}>
      <div className={styles.boardPick} role="group" aria-label={t("connect.board")}>
        {boards.map((b) => (
          <button key={b.id} type="button" aria-pressed={b.id === board.id} onClick={() => setBoardId(b.id)}>
            {b.display.short}
          </button>
        ))}
      </div>
      {chip ? <FormPicker chip={chip} value={form} onChange={setForm} /> : null}
      {/* The bare chip on a 5 V board: its signals do not take that level. */}
      {chip && form === "chip" && logic > chip.inputs.max && <p className={styles.alert}>{t("chip.level", { volts: num(logic, lang), max: num(chip.inputs.max, lang) })}</p>}
      <p className={styles.note}>{t("connect.logic", { board: board.display.short, volts: num(logic, lang) })}</p>
      {needsDivider && <p className={styles.alert}>{t("connect.divider", { drives: num(module.drives ?? 0, lang), volts: num(logic, lang) })}</p>}
      {lowHigh && module.inputHigh && (
        <p className={styles.alert}>
          {t("connect.inputHigh", { need: num(Math.round(module.inputHigh.ratio * module.inputHigh.supply * 100) / 100, lang), volts: num(logic, lang) })}
        </p>
      )}
      {module.load?.supply === "separate" && <p className={styles.alert}>{module.load.why[lang]}</p>}
      {module.load?.motor && module.nivel !== undefined && visibleIn("colegio", module.nivel) && board.id === "arduino-uno-r3" && <p className={styles.note}>{t("connect.holder")}</p>}
      {conn.pins ? (
        <>
          <table className={styles.table}>
            <caption>{t("connect.caption", { name, board: board.display.short })}</caption>
            <thead>
              <tr>
                <th scope="col">{t("connect.signal")}</th>
                <th scope="col">{t("connect.pin")}</th>
                <th scope="col">{t("connect.needs")}</th>
              </tr>
            </thead>
            <tbody>
              {module.signals.map((s) => (
                <tr key={s.name}>
                  <th scope="row">{s.name}</th>
                  <td>
                    <code>{conn.pins?.[s.name] ?? "—"}</code>
                  </td>
                  <td>{t(`needs.${s.needs}`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <MiniSchematic module={module} board={board} pins={conn.pins} name={name} form={form} />
          {chip && form === "chip" ? <ChipNeeds chip={chip} address={module.i2c?.default} /> : null}
        </>
      ) : (
        <p className={styles.note}>{t(`connect.no.${conn.why ?? "pins"}`, { board: board.display.short })}</p>
      )}
    </div>
  );
}

function MiniSchematic({ module, board, pins, name, form }: { readonly module: ModulePack; readonly board: Board; readonly pins: Readonly<Record<string, string>>; readonly name: string; readonly form: Form }) {
  const { t } = useTranslation("parts");
  const text = useModuleText();
  const src = useMemo(() => {
    const state = { boards: [board.id], links: [], increments: [], parts: [{ id: "p1", module: module.id, board: board.id, pins: { ...pins }, options: { form } }] };
    const netlist = buildNetlist(state, catalog, { boardName: () => board.display.short, partName: (m) => text.name(m) });
    const sheet = layoutSchematic(netlist, { stack: "column", boardOf: () => board });
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(schematicSvg(sheet, `${name} · ${board.display.short}`))}`;
  }, [module, board, pins, name, text, form]);
  return (
    <figure className={styles.schematic}>
      <img src={src} alt={t("connect.schematicAlt", { name, board: board.display.short })} />
      <figcaption>
        {t("connect.schematic")} <Link to="/projects">{t("connect.toProject")}</Link>
      </figcaption>
    </figure>
  );
}

function Code({ module }: { readonly module: ModulePack }) {
  const { t } = useTranslation("parts");
  const { t: tl } = useTranslation("lesson");
  const fws = exampleFrameworks(module.id);
  const [fw, setFw] = useState<Framework | undefined>(fws[0]);
  const source = useQuery({
    queryKey: ["part-example", module.id, fw],
    queryFn: () => loadExample(module.id, fw as Framework) ?? Promise.resolve(""),
    enabled: fw !== undefined,
    staleTime: Number.POSITIVE_INFINITY,
  });
  if (!fw) return <p className={styles.note}>{t(blockOf(module.id) ? "code.power" : module.source ? "code.source" : "code.none")}</p>;
  const where = EXAMPLE_BOARD[fw];
  return (
    <div className={styles.code}>
      <div className={styles.boardPick} role="group" aria-label={t("code.framework")}>
        {fws.map((f) => (
          <button key={f} type="button" aria-pressed={f === fw} onClick={() => setFw(f)}>
            {tl(`framework.names.${f}`)}
          </button>
        ))}
      </div>
      <p className={styles.note}>
        {t("code.where", { board: getBoard(where.board)?.display.short ?? where.board, path: `packs/firmware/parts/${module.id}/${fw}/${where.file}` })}
      </p>
      {/* eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- focusable so keyboard users can scroll it */}
      <pre className={styles.source} tabIndex={0} role="region" aria-label={t("code.label", { framework: tl(`framework.names.${fw}`) })}>
        <code>{source.data ?? ""}</code>
      </pre>
    </div>
  );
}

function Specs({ module, lang }: { readonly module: ModulePack; readonly lang: Lang }) {
  const { t } = useTranslation("parts");
  const { t: chip } = useTranslation("chip");
  const plainChip = chip as unknown as (key: string, options: Readonly<Record<string, unknown>>) => unknown;
  const rows: [string, string][] = [];
  if (module.source) rows.push([t("specs.source"), t(blockOf(module.id) ? "specs.powerValue" : "specs.sourceValue", { volts: num(module.source.volts, lang), max: num(module.source.max, lang) })]);
  else rows.push([t("specs.bus"), t(`bus.${module.bus}`)]);
  rows.push([t("specs.signals"), module.source ? t("specs.noSignals") : module.signals.map((s) => `${s.name} (${t(`needs.${s.needs}`)})`).join(", ")]);
  if (module.supply) rows.push([t("specs.supply"), `${num(module.supply.min, lang)}–${num(module.supply.max, lang)} V${module.supply.note ? ` · ${module.supply.note}` : ""}`]);
  if (module.load?.motor) rows.push([t(blockOf(module.id) ? (module.source ? "specs.input" : "specs.cell") : "specs.motor", { pin: module.load.motor.pin }), `${num(module.load.motor.min, lang)}–${num(module.load.motor.max, lang)} V`]);
  if (module.drives !== undefined) rows.push([t("specs.drives"), `${num(module.drives, lang)} V`]);
  if (module.inputHigh)
    rows.push([t("specs.inputHigh"), t("specs.inputHighValue", { ratio: num(module.inputHigh.ratio, lang), supply: num(module.inputHigh.supply, lang), where: module.inputHigh.where })]);
  const modes = plainChip(`sensors.modes.${module.id}`, { returnObjects: true, defaultValue: [] });
  for (const [i, p] of (module.power ?? []).entries())
    rows.push([t("specs.current", { mode: Array.isArray(modes) ? (modes[i] ?? p.mode) : p.mode }), `${[p.currentMa.typ !== undefined ? `${t("specs.typ")} ${num(p.currentMa.typ, lang)}` : "", p.currentMa.max !== undefined ? `${t("specs.max")} ${num(p.currentMa.max, lang)}` : ""].filter(Boolean).join(" · ")} mA (${p.where})`]);
  if (module.load) {
    const parts = [t(`specs.load.${module.load.supply}`)];
    if (module.load.peakMa) parts.push(t("specs.peak", { ma: module.load.peakMa }));
    if (module.load.perUnitMa) parts.push(t("specs.perUnit", { ma: module.load.perUnitMa }));
    rows.push([t("specs.loadTitle"), parts.join(" · ")]);
  }
  if (module.i2c) rows.push([t("specs.i2c"), module.i2c.addresses.map((a) => `0x${a.toString(16)}`).join(", ")]);
  if (!module.source) rows.push([t("specs.engines"), module.simulation.engines.length ? module.simulation.engines.map((e) => t(`engine.${e}`)).join(", ") : t("specs.noEngine")]);
  return (
    <div className={styles.specs}>
      <table className={styles.table}>
        <caption>{t("specs.caption")}</caption>
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <th scope="row">{k}</th>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {module.datasheet ? (
        <section>
          <h3>{t("specs.sources")}</h3>
          <p>
            <a href={module.datasheet.url} rel="noreferrer noopener" target="_blank">
              {module.datasheet.title}
            </a>
          </p>
          <ul className={styles.cites}>
            {module.datasheet.cite.map((c) => (
              <li key={c.what}>
                {c.what} — <i>{c.where}</i>
              </li>
            ))}
          </ul>
          {module.genericWhy && <p className={styles.note}>{module.genericWhy[lang]}</p>}
        </section>
      ) : (
        <p className={styles.note}>{module.genericWhy?.[lang] ?? t("specs.generic")}</p>
      )}
      {module.verify && (
        <p className={styles.verify}>
          <b>{t("specs.verify")}</b> {module.verify[lang]}
        </p>
      )}
    </div>
  );
}
