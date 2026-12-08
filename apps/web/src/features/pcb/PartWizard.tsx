import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { auditFootprint, comparePins } from "@/domain/pcb/audit";
import { Button, ButtonRow } from "@/ui/Button";
import { ScrollBox } from "@/ui/ScrollBox";
import {
  type Component,
  componentSymbolSvgUrl,
  footprintGlbUrl,
  footprintQuery,
  footprintSvgUrl,
  projectLibrary,
  searchQuery,
  symbolQuery,
  symbolSvgUrl,
} from "./api";
import { NeedsApi } from "./ApiNotice";
import { GlbStage } from "./GlbStage";
import { dynamicT } from "./i18n";
import styles from "./pcb.module.css";

// #/pcb/parts?q=…: from a part's name to a symbol, a footprint and a 3D model in a KiCad project,
// in the six steps of the PCB handbook's method (search, datasheet, symbol and footprint, audit,
// add to the project, 3D). The API searches KiCad's official libraries locally and the course's
// component packs; SnapEDA is only linked.

const STEPS = ["search", "datasheet", "choose", "audit", "add", "model"] as const;
type Step = (typeof STEPS)[number];

interface LibRef {
  readonly lib: string;
  readonly name: string;
}

/** What the reader picked: a course component (its symbol is generated) or an official symbol. */
type Pick =
  | { readonly kind: "component"; readonly component: Component; readonly footprint: LibRef | null }
  | { readonly kind: "symbol"; readonly symbol: LibRef; readonly footprint: LibRef | null };

const splitRef = (ref: string): LibRef | null => {
  const [lib, name] = ref.split(":");
  return lib && name ? { lib, name } : null;
};

export function PartWizard() {
  const { t } = useTranslation("pcb");
  return (
    <section className={styles.page} aria-labelledby="parts-title">
      <header className={styles.header}>
        <p className={styles.kicker}>
          <Link to="/pcb">{t("home.kicker")}</Link>
        </p>
        <h2 id="parts-title">{t("parts.title")}</h2>
        <p>{t("parts.intro")}</p>
      </header>
      <NeedsApi>
        <Wizard />
      </NeedsApi>
    </section>
  );
}

function Wizard() {
  const { t } = useTranslation("pcb");
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const [step, setStep] = useState<Step>("search");
  const [pick, setPick] = useState<Pick | null>(null);
  const [ticked, setTicked] = useState<Record<string, boolean>>({});

  const reached = (s: Step) => s === "search" || (pick !== null && (["datasheet", "choose"].includes(s) || pick.footprint !== null));
  const at = STEPS.indexOf(step);
  const previous = STEPS[at - 1];
  const following = STEPS[at + 1];
  const go = (s: Step) => {
    setStep(s);
    document.getElementById("wizard-step")?.focus();
  };

  return (
    <div className={styles.wizard}>
      <nav aria-label={t("parts.steps")}>
        <ol className={styles.stepper}>
          {STEPS.map((s, i) => (
            <li key={s}>
              <button
                type="button"
                aria-current={s === step ? "step" : undefined}
                data-done={i < at}
                disabled={!reached(s)}
                onClick={() => go(s)}
              >
                <span className={styles.stepDot}>{i + 1}</span>
                {t(`parts.step.${s}`)}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <section className={styles.card} aria-labelledby="wizard-step" aria-live="polite">
        <h3 id="wizard-step" tabIndex={-1}>
          {at + 1}. {t(`parts.step.${step}`)}
        </h3>
        {step === "search" ? (
          <SearchStep
            q={q}
            onSearch={(next) => setParams(next ? { q: next } : {}, { replace: true })}
            pick={pick}
            onPick={(p) => {
              setPick(p);
              setTicked({});
              go("datasheet");
            }}
          />
        ) : null}
        {step === "datasheet" && pick ? <DatasheetStep pick={pick} /> : null}
        {step === "choose" && pick ? <ChooseStep pick={pick} q={q} onFootprint={(footprint) => setPick({ ...pick, footprint })} /> : null}
        {step === "audit" && pick?.footprint ? (
          <AuditStep pick={pick} footprint={pick.footprint} ticked={ticked} onTick={(k) => setTicked((p) => ({ ...p, [k]: !p[k] }))} />
        ) : null}
        {step === "add" && pick?.footprint ? <AddStep pick={pick} footprint={pick.footprint} /> : null}
        {step === "model" && pick?.footprint ? (
          <GlbStage src={footprintGlbUrl(pick.footprint.lib, pick.footprint.name)} label={t("parts.model.alt", { name: pick.footprint.name })} />
        ) : null}

        <div className={styles.actions}>
          {previous ? <Button onClick={() => go(previous)}>{t("parts.back")}</Button> : <span />}
          {following && reached(following) ? (
            <Button onClick={() => go(following)}>{t("parts.next")}</Button>
          ) : null}
        </div>
      </section>
    </div>
  );
}

function SearchStep({ q, onSearch, pick, onPick }: { q: string; onSearch: (q: string) => void; pick: Pick | null; onPick: (p: Pick) => void }) {
  const { t } = useTranslation("pcb");
  const [text, setText] = useState(q);
  const result = useQuery({ ...searchQuery(q), enabled: q.length > 0 });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSearch(text.trim());
  };
  const data = result.data;
  return (
    <>
      <form className={styles.searchRow} role="search" onSubmit={submit}>
        <input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("parts.search.placeholder")}
          aria-label={t("parts.search.label")}
        />
        <Button type="submit">{t("parts.search.go")}</Button>
      </form>
      {result.isFetching ? <p role="status">{t("parts.search.searching")}</p> : null}
      {data ? (
        <>
          {data.components.length ? (
            <section aria-label={t("parts.search.components")}>
              <h4>{t("parts.search.components")}</h4>
              <ul className={styles.hits}>
                {data.components.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      className={styles.hit}
                      aria-pressed={pick?.kind === "component" && pick.component.id === c.id}
                      onClick={() => onPick({ kind: "component", component: c, footprint: splitRef(c.package.kicadFootprint) })}
                    >
                      <b>{c.mpn}</b>
                      <span>
                        {c.manufacturer} · {c.description}
                      </span>
                      <span className={styles.source}>{t("parts.source.pack")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <section aria-label={t("parts.search.symbols")}>
            <h4>{t("parts.search.symbols")}</h4>
            {data.symbols.length ? (
              <ul className={styles.hits}>
                {data.symbols.slice(0, 10).map((s) => (
                  <li key={`${s.lib}:${s.name}`}>
                    <button
                      type="button"
                      className={styles.hit}
                      aria-pressed={pick?.kind === "symbol" && pick.symbol.lib === s.lib && pick.symbol.name === s.name}
                      onClick={() => onPick({ kind: "symbol", symbol: { lib: s.lib, name: s.name }, footprint: splitRef(s.footprint) })}
                    >
                      <b>
                        {s.lib}:{s.name}
                      </b>
                      <span>{s.description}</span>
                      <span className={styles.source}>{t("parts.source.kicad", { kicad: data.kicad ?? "" })}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.muted}>{t("parts.search.noSymbols")}</p>
            )}
          </section>
          <p className={styles.small}>
            {t("parts.search.elsewhere")}{" "}
            {data.links.map((l) => (
              <a key={l.source} href={l.url} target="_blank" rel="noopener noreferrer">
                {dynamicT(t)(`parts.links.${l.source}`, { defaultValue: l.source })}
              </a>
            ))}
            <span className="visually-hidden"> {t("parts.newTab")}</span>
          </p>
        </>
      ) : null}
      {!q ? <p className={styles.muted}>{t("parts.search.hint")}</p> : null}
    </>
  );
}

function DatasheetStep({ pick }: { pick: Pick }) {
  const { t } = useTranslation("pcb");
  const symbol = useQuery({ ...symbolQuery(pick.kind === "symbol" ? pick.symbol.lib : "", pick.kind === "symbol" ? pick.symbol.name : ""), enabled: pick.kind === "symbol" });
  if (pick.kind === "component") {
    const c = pick.component;
    return (
      <>
        <p>
          <a href={c.datasheet.url} target="_blank" rel="noopener noreferrer">
            {c.datasheet.title}
          </a>
          <span className="visually-hidden"> {t("parts.newTab")}</span>
        </p>
        <p>{t("parts.datasheet.find")}</p>
        <ul>
          {c.datasheet.find.map((f) => (
            <li key={f.what}>
              <strong>{dynamicT(t)(`parts.datasheet.what.${f.what}`, { defaultValue: f.what })}:</strong> <span lang="en">{f.where}</span>
            </li>
          ))}
        </ul>
        <h4>{t("parts.datasheet.pins", { count: c.pins.length })}</h4>
        <ScrollBox label={t("parts.datasheet.pins", { count: c.pins.length })}>
          <table className={styles.compare}>
            <thead>
              <tr>
                <th>{t("parts.table.pin")}</th>
                <th>{t("parts.table.name")}</th>
                <th>{t("parts.table.role")}</th>
              </tr>
            </thead>
            <tbody lang="en">
              {[...c.pins]
                .sort((a, b) => a.number - b.number)
                .map((p) => (
                  <tr key={p.number}>
                    <td className={styles.mono}>{p.number}</td>
                    <td className={styles.mono}>{p.name}</td>
                    <td>{p.role}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </ScrollBox>
        <p className={`${styles.small} ${styles.muted}`}>{t("parts.datasheet.source", { source: c.source })}</p>
      </>
    );
  }
  const datasheet = symbol.data?.datasheet;
  return (
    <>
      {datasheet ? (
        <p>
          <a href={datasheet} target="_blank" rel="noopener noreferrer">
            {t("parts.datasheet.open")}
          </a>
          <span className="visually-hidden"> {t("parts.newTab")}</span>
        </p>
      ) : (
        <p className={styles.muted}>{t("parts.datasheet.none")}</p>
      )}
      <p>{t("parts.datasheet.generic")}</p>
    </>
  );
}

function ChooseStep({ pick, q, onFootprint }: { pick: Pick; q: string; onFootprint: (f: LibRef) => void }) {
  const { t } = useTranslation("pcb");
  const related = pick.kind === "component" ? splitRef(pick.component.kicad.related ?? "") : null;
  const official = pick.kind === "symbol" ? pick.symbol : null;
  const symbolRef = official ?? related;
  const symbol = useQuery({ ...symbolQuery(symbolRef?.lib ?? "", symbolRef?.name ?? ""), enabled: symbolRef !== null });
  const search = useQuery({ ...searchQuery(q), enabled: q.length > 0 });
  const candidates: LibRef[] = [];
  const add = (f: LibRef | null) => {
    if (f && !candidates.some((c) => c.lib === f.lib && c.name === f.name)) candidates.push(f);
  };
  add(pick.footprint);
  if (pick.kind === "component") add(splitRef(pick.component.package.kicadFootprint));
  symbol.data?.footprints.forEach((f) => add(f));
  search.data?.footprints.slice(0, 6).forEach((f) => add(f));

  return (
    <>
      <h4>{t("parts.choose.symbol")}</h4>
      {pick.kind === "component" ? (
        <>
          <p>{t("parts.choose.generated", { mpn: pick.component.mpn })}</p>
          {pick.component.kicad.note ? (
            <p className={`${styles.small} ${styles.muted}`} lang="en">
              {pick.component.kicad.note}
            </p>
          ) : null}
          <img className={styles.preview} src={componentSymbolSvgUrl(pick.component.id)} alt={t("parts.choose.symbolAlt", { name: pick.component.mpn })} />
          {related && symbol.data ? (
            <>
              <h4>{t("parts.choose.compare", { related: `${related.lib}:${related.name}` })}</h4>
              <PinCompare table={pick.component.pins} pins={symbol.data.pinList} />
            </>
          ) : null}
        </>
      ) : (
        <img className={styles.preview} src={symbolSvgUrl(pick.symbol.lib, pick.symbol.name)} alt={t("parts.choose.symbolAlt", { name: pick.symbol.name })} />
      )}

      <h4>{t("parts.choose.footprint")}</h4>
      <ul className={styles.hits}>
        {candidates.map((f) => (
          <li key={`${f.lib}:${f.name}`}>
            <button
              type="button"
              className={styles.hit}
              aria-pressed={pick.footprint?.lib === f.lib && pick.footprint.name === f.name}
              onClick={() => onFootprint(f)}
            >
              <b>
                {f.lib}:{f.name}
              </b>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function PinCompare({ table, pins }: { table: readonly { number: number; name: string }[]; pins: readonly { number: string; name: string }[] }) {
  const { t } = useTranslation("pcb");
  const rows = comparePins(table, pins);
  const same = rows.filter((r) => r.same).length;
  return (
    <>
      <p role="status">{t("parts.choose.same", { same, total: rows.length })}</p>
      <ScrollBox label={t("parts.choose.compareTable")}>
        <table className={styles.compare}>
          <thead>
            <tr>
              <th>{t("parts.table.pin")}</th>
              <th>{t("parts.table.datasheet")}</th>
              <th>{t("parts.table.symbol")}</th>
              <th>{t("parts.table.ok")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.number}>
                <td className={styles.mono}>{r.number}</td>
                <td className={styles.mono}>{r.want ?? "—"}</td>
                <td className={styles.mono}>{r.have ?? "—"}</td>
                <td className={styles.verdict} data-ok={r.same}>
                  {r.same ? "✓" : "✗"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollBox>
    </>
  );
}

const MANUAL = ["view", "pad1", "silk", "paste", "clearance"] as const;

function AuditStep({ pick, footprint, ticked, onTick }: { pick: Pick; footprint: LibRef; ticked: Readonly<Record<string, boolean>>; onTick: (k: string) => void }) {
  const { t } = useTranslation("pcb");
  const fp = useQuery(footprintQuery(footprint.lib, footprint.name));
  const symbolRef = pick.kind === "symbol" ? pick.symbol : null;
  const symbol = useQuery({ ...symbolQuery(symbolRef?.lib ?? "", symbolRef?.name ?? ""), enabled: symbolRef !== null });
  const want =
    pick.kind === "component"
      ? { pins: pick.component.package.pins, pitch: pick.component.package.pitch, body: pick.component.package.body }
      : symbol.data
        ? { pins: symbol.data.pinList.length }
        : null;
  if (fp.isPending || !want) return <p role="status">{t("parts.loading")}</p>;
  if (fp.isError) return <p role="alert">{t("parts.failed")}</p>;
  const rows = auditFootprint(fp.data, want);
  return (
    <>
      <p>
        <span className={styles.mono}>
          {footprint.lib}:{footprint.name}
        </span>
      </p>
      <img className={styles.preview} src={footprintSvgUrl(footprint.lib, footprint.name)} alt={t("parts.audit.alt", { name: footprint.name })} />
      <ScrollBox label={t("parts.audit.table")}>
        <table className={styles.compare}>
          <thead>
            <tr>
              <th>{t("parts.audit.check")}</th>
              <th>{t("parts.audit.expected")}</th>
              <th>{t("parts.audit.actual")}</th>
              <th>{t("parts.table.ok")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{t(`parts.audit.rows.${r.id}`)}</td>
                <td className={styles.mono}>{r.expected}</td>
                <td className={styles.mono}>{r.actual}</td>
                <td className={styles.verdict} data-ok={r.ok}>
                  {r.ok ? "✓" : "✗"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollBox>
      <h4>{t("parts.audit.manual")}</h4>
      <ul className={styles.bare}>
        {MANUAL.map((k) => (
          <li key={k}>
            <label className={styles.check}>
              <input type="checkbox" checked={Boolean(ticked[k])} onChange={() => onTick(k)} />
              <span>{t(`parts.audit.items.${k}`)}</span>
            </label>
          </li>
        ))}
      </ul>
    </>
  );
}

function AddStep({ pick, footprint }: { pick: Pick; footprint: LibRef }) {
  const { t } = useTranslation("pcb");
  const [nickname, setNickname] = useState("project");
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">("idle");
  const valid = /^[A-Za-z0-9_-]{1,40}$/.test(nickname);
  const download = async () => {
    setState("busy");
    try {
      const blob = await projectLibrary({
        symbol: pick.kind === "component" ? { component: pick.component.id } : pick.symbol,
        footprint,
        nickname,
      });
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = `${nickname}-library.zip`;
      a.click();
      URL.revokeObjectURL(href);
      setState("done");
    } catch {
      setState("failed");
    }
  };
  return (
    <>
      <p>{t("parts.add.intro")}</p>
      <label className={styles.field}>
        <span>{t("parts.add.nickname")}</span>
        <input value={nickname} onChange={(e) => setNickname(e.target.value)} aria-invalid={!valid} />
      </label>
      <pre className={`${styles.results} ${styles.libTable}`} dir="ltr">
        {`sym-lib-table   ${nickname} → \${KIPRJMOD}/libs/${nickname}.kicad_sym\nfp-lib-table    ${nickname} → \${KIPRJMOD}/libs/${nickname}.pretty\nlibs/3d/        ${t("parts.add.models")}`}
      </pre>
      <ButtonRow>
        <Button onClick={() => void download()} disabled={!valid || state === "busy"}>
          {t("parts.add.download")}
        </Button>
      </ButtonRow>
      <p role="status">{state === "done" ? t("parts.add.done") : state === "failed" ? t("parts.failed") : null}</p>
      <ol className={styles.small}>
        <li>{t("parts.add.how.copy")}</li>
        <li>{t("parts.add.how.merge")}</li>
        <li>{t("parts.add.how.place", { nickname })}</li>
      </ol>
    </>
  );
}
