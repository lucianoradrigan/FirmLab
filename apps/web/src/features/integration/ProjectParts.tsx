import type { ModulePack } from "@firmlab/pack-schema/module";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { Board } from "@/domain/board";
import { connectPart, type PinChoice, partBus, pinChoices, TEMPLATES } from "@/domain/connections/autowire";
import { newId, type Part, POWER_SOURCES, type PowerSource, type ProjectState } from "@/domain/integration";
import { addressOf, DEFAULT_LEDS, mcuPinOf } from "@/domain/project-wiring";
import { BUS_PULLUP, boardPullup, ledResistor } from "@/domain/schematic/netlist";
import { kitPinNote } from "@/platform/board-registry";
import { catalog, moduleList } from "@/platform/module-registry";
import { PartForm } from "@/features/parts/ChipForm";
import styles from "./Integration.module.css";
import { useModuleText } from "./module-text";

const hex = (n: number) => `0x${n.toString(16).toUpperCase().padStart(2, "0")}`;

/** A pin as the board labels it: "D14 PB9 (PB9)", "GPIO8". */
const pinText = (board: Board | undefined, pin: string) => {
  const label = board?.pinLabels[pin];
  return label && label !== pin ? `${label} (${mcuPinOf(pin)})` : mcuPinOf(pin);
};

/**
 * The project's parts (Etapa 26.2): a template or a part from the catalogue is added already
 * connected (to the board's bus, to free pins that can do it); each part says in one line where it
 * went, and its pins can be changed, every choice with its reason. And per board, the I²C pull-ups.
 */
export function ProjectParts(props: {
  readonly boards: readonly Board[];
  readonly state: ProjectState;
  readonly names: ReadonlyMap<string, string>;
  readonly onChange: (parts: Part[]) => void;
  readonly onPullups: (pullups: Record<string, boolean>) => void;
}) {
  const { t } = useTranslation("integration");
  const text = useModuleText();
  const modules = moduleList();
  const [pick, setPick] = useState(modules[0]?.id ?? "");
  const [on, setOn] = useState("");
  const [added, setAdded] = useState("");
  const { boards, onChange, state } = props;
  const parts = state.parts ?? [];
  const target = boards.find((b) => b.id === on) ?? boards[0];
  const set = (id: string, change: Partial<Part>) => onChange(parts.map((p) => (p.id === id ? { ...p, ...change } : p)));
  /** Add a part and connect it, in one step. */
  const addPart = (module: string, options?: Part["options"]) => {
    if (!target || !catalog.module(module)) return;
    const part: Part = { id: newId(), module, board: target.id, pins: {}, ...(options ? { options } : {}) };
    const c = connectPart(state, catalog, part);
    onChange([...parts, { ...part, pins: c.pins, ...(c.address !== undefined ? { address: c.address } : {}) }]);
    setAdded(t("parts.added", { part: text.name(module), board: target.display.short }));
  };
  /** Connect a part again, from scratch (after moving it to another board). */
  const reconnect = (part: Part, change: Partial<Part> = {}) => {
    const next = { ...part, ...change, pins: {} };
    const c = connectPart({ ...state, parts: parts.filter((x) => x.id !== part.id) }, catalog, next);
    set(part.id, { ...change, pins: c.pins, ...(c.address !== undefined ? { address: c.address } : {}) });
  };
  // Boards with parts on I²C: their pull-ups, on the board or FirmLab's.
  const i2cBoards = boards.filter((b) => parts.some((x) => x.board === b.id && catalog.module(x.module)?.signals.some((sg) => sg.needs === "i2c-sda")));

  return (
    <section aria-labelledby="parts-title" className={styles.section}>
      <div className={styles.sectionHead}>
        <h3 id="parts-title">{t("parts.title")}</h3>
        <p>{t("parts.hint")}</p>
      </div>
      <ol className={styles.parts}>
        {parts.map((part) => {
          const module = catalog.module(part.module);
          const board = boards.find((b) => b.id === part.board);
          return (
            <li key={part.id} className={styles.part}>
              <div className={styles.partHead}>
                <span className={styles.partName}>
                  {/* Etapa 23.3: the part's page, with its wiring, code and safety notes. */}
                  {module ? <Link to={`/parts/${part.module}`}>{text.name(part.module)}</Link> : text.name(part.module)}
                </span>
                <span className={styles.meta}>{props.names.get(part.id)}</span>
                <label className={styles.field}>
                  <span>{t("parts.board")}</span>
                  <select value={part.board} onChange={(e) => reconnect(part, { board: e.target.value })}>
                    {boards.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.display.short}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" className={styles.quiet} onClick={() => onChange(parts.filter((p) => p.id !== part.id))}>
                  {t("editor.remove")}
                </button>
              </div>
              {module ? <ModuleFacts module={module} /> : null}
              {module && board ? <PartSetup module={module} board={board} part={part} onChange={(options) => set(part.id, { options })} /> : null}
              {/* Línea P, P1: the same part as a module or as the bare chip, with what it needs around it. */}
              {module?.forms && board ? <PartForm chip={module.forms.chip} part={part} address={addressOf(part, module)} onChange={(options) => set(part.id, { options })} /> : null}
              {module && board ? <PartLine part={part} module={module} board={board} /> : null}
              {module && board && part.module === "led" ? (
                <label className={styles.field}>
                  <span>{t("parts.resistor")}</span>
                  <input
                    type="number"
                    min={10}
                    max={100000}
                    step={10}
                    value={part.options?.resistor ?? ledResistor(board.logicVolts)}
                    onChange={(e) => {
                      const r = Math.round(Number(e.target.value));
                      if (r >= 10 && r <= 100_000) set(part.id, { options: { ...part.options, resistor: r } });
                    }}
                  />
                  <span className={styles.meta}>{t("parts.resistorHint", { ohms: ledResistor(board.logicVolts), volts: board.logicVolts ?? 3.3 })}</span>
                </label>
              ) : null}
              {module && board && part.module === "button" ? (
                <label className={styles.field}>
                  <span>{t("parts.pullup")}</span>
                  <select value={part.options?.pullup ?? "internal"} onChange={(e) => set(part.id, { options: { ...part.options, pullup: e.target.value === "external" ? "external" : "internal" } })}>
                    <option value="internal">{t("parts.pullupInternal")}</option>
                    <option value="external">{t("parts.pullupExternal")}</option>
                  </select>
                </label>
              ) : null}
              {module && board ? (
                <details className={styles.pinEdit}>
                  <summary>{t("parts.changePins")}</summary>
                  <div className={styles.pins}>
                    {module.signals.map((s) => (
                      <SignalPin
                        key={s.name}
                        board={board}
                        signal={s}
                        pin={part.pins[s.name] ?? ""}
                        choices={pinChoices(state, catalog, board.id, part.id, s.needs, kitPinNote)}
                        partName={(id) => (id.startsWith("link:") ? `#${Number(id.slice(5)) + 1}` : (props.names.get(id) ?? id))}
                        onPin={(pin) => set(part.id, { pins: { ...part.pins, [s.name]: pin } })}
                      />
                    ))}
                    {module.i2c ? (
                      <label className={styles.field}>
                        <span>{t("parts.address")}</span>
                        <select value={addressOf(part, module)} onChange={(e) => set(part.id, { address: Number(e.target.value) })}>
                          {module.i2c.addresses.map((a) => (
                            <option key={a} value={a}>
                              {hex(a)}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : null}
                  </div>
                  <button type="button" className={styles.quiet} onClick={() => reconnect(part)}>
                    {t("parts.reconnect")}
                  </button>
                </details>
              ) : null}
            </li>
          );
        })}
      </ol>
      {boards.length && target ? (
        <div className={styles.addPart}>
          <div className={styles.templates} role="group" aria-label={t("parts.templates")}>
            {TEMPLATES.filter((x) => x.module !== null).map((x) => (
              <button key={x.id} type="button" className={styles.secondary} onClick={() => x.module && addPart(x.module, "options" in x ? x.options : undefined)}>
                {t(`parts.template.${x.id}`)}
              </button>
            ))}
          </div>
          <form
            className={styles.newForm}
            onSubmit={(e) => {
              e.preventDefault();
              addPart(pick);
            }}
          >
            <label className={styles.field}>
              <span>{t("parts.part")}</span>
              <select value={pick} onChange={(e) => setPick(e.target.value)}>
                {(["input", "sensor", "actuator", "display", "peripheral", "power"] as const).map((kind) => (
                  <optgroup key={kind} label={t(`kinds.${kind}`)}>
                    {modules
                      .filter((m) => m.kind === kind)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {text.name(m.id)}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            </label>
            {boards.length > 1 ? (
              <label className={styles.field}>
                <span>{t("parts.board")}</span>
                <select value={target.id} onChange={(e) => setOn(e.target.value)}>
                  {boards.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.display.short}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <button type="submit" className={styles.primary}>
              {t("parts.addConnect")}
            </button>
          </form>
          <p role="status" className={styles.meta}>
            {added}
          </p>
        </div>
      ) : (
        <p className={styles.empty}>{t("parts.noBoards")}</p>
      )}
      {i2cBoards.map((b) => {
        const onBoard = boardPullup(b.id, undefined, undefined, kitPinNote) ?? pullupOnPins(b, parts);
        if (onBoard) return <p key={b.id} className={styles.meta}>{t("parts.pullupsOnBoard", { board: b.display.short, ohms: String(onBoard / 1000).replace(".", ",") })}</p>;
        return (
          <label key={b.id} className={styles.check}>
            <input type="checkbox" checked={state.pullups?.[b.id] !== false} onChange={(e) => props.onPullups({ ...state.pullups, [b.id]: e.target.checked })} />
            {t("parts.pullups", { board: b.display.short, ohms: String(BUS_PULLUP / 1000).replace(".", ",") })}
          </label>
        );
      })}
    </section>
  );
}

/** The kit's pull-ups on the pins a part's SDA and SCL went to, if its notes say so. */
function pullupOnPins(board: Board, parts: readonly Part[]): number | null {
  for (const part of parts.filter((x) => x.board === board.id)) {
    const mod = catalog.module(part.module);
    const sda = mod?.signals.find((s) => s.needs === "i2c-sda");
    const scl = mod?.signals.find((s) => s.needs === "i2c-scl");
    const r = boardPullup(board.id, sda ? part.pins[sda.name] : undefined, scl ? part.pins[scl.name] : undefined, kitPinNote);
    if (r) return r;
  }
  return null;
}

/** Where a part went, in one line: "I²C bus of the ESP32-S3 · SDA→GPIO8 · SCL→GPIO9 · 0x77". */
function PartLine({ part, module, board }: { readonly part: Part; readonly module: ModulePack; readonly board: Board }) {
  const { t } = useTranslation("integration");
  const bus = partBus(module);
  const pins = module.signals.map((s) => `${s.name}→${part.pins[s.name] ? pinText(board, part.pins[s.name] ?? "") : "—"}`).join(" · ");
  const address = addressOf(part, module);
  return (
    <p className={styles.partLine} data-bus={bus}>
      {module.source ? t("parts.source", { board: board.display.short }) : <><b>{t(`parts.on.${bus}`, { board: board.display.short })}</b> {pins}</>}
      {address !== undefined ? ` · ${hex(address)}` : ""}
    </p>
  );
}

function ModuleFacts({ module }: { readonly module: ModulePack }) {
  const { t, i18n } = useTranslation("integration");
  const text = useModuleText();
  const v = new Intl.NumberFormat(i18n.language);
  return (
    <p className={styles.meta}>
      {text.description(module.id)}{" "}
      {module.supply ? <span>{t("parts.supply", { min: v.format(module.supply.min), max: v.format(module.supply.max) })}. </span> : null}
      {module.datasheet ? (
        <a href={module.datasheet.url} target="_blank" rel="noreferrer">
          {t("parts.datasheet")}
        </a>
      ) : (
        t("parts.generic")
      )}
    </p>
  );
}

/**
 * Etapa 23.4: the part's safety notes, and how it is fed and adapted, for the parts where the
 * wiring checks depend on it (a divider on an HC-SR04's echo, a servo's or a strip's supply…).
 */
function PartSetup({ module, board, part, onChange }: { readonly module: ModulePack; readonly board: Board; readonly part: Part; readonly onChange: (options: NonNullable<Part["options"]>) => void }) {
  const { t, i18n } = useTranslation("integration");
  const lang = i18n.language.startsWith("es") ? "es" : "en";
  const opts = part.options ?? {};
  const logic = board.logicVolts;
  const divider = module.drives !== undefined && logic !== undefined && module.drives > logic;
  const shifter = module.inputHigh !== undefined && logic !== undefined && module.inputHigh.ratio * module.inputHigh.supply > logic;
  const load = module.load?.supply === "separate";
  const rgb = module.simulation.part === "led-rgb";
  const stepper = module.simulation.part === "stepper";
  if (!divider && !shifter && !load && !rgb && !module.safety) return null;
  return (
    <div className={styles.partSetup}>
      {module.safety ? (
        <ul className={styles.safety} aria-label={t("parts.safety")}>
          {module.safety.map((s) => (
            <li key={s.en}>{s[lang]}</li>
          ))}
        </ul>
      ) : null}
      {divider || shifter || load || rgb ? (
        <fieldset className={styles.options}>
          <legend>{t("parts.options")}</legend>
          {divider ? (
            <label className={styles.check}>
              <input type="checkbox" checked={opts.divider ?? false} onChange={(e) => onChange({ ...opts, divider: e.target.checked })} />
              {t("parts.divider")}
            </label>
          ) : null}
          {shifter ? (
            <label className={styles.check}>
              <input type="checkbox" checked={opts.levelShifter ?? false} onChange={(e) => onChange({ ...opts, levelShifter: e.target.checked })} />
              {t("parts.levelShifter")}
            </label>
          ) : null}
          {rgb ? (
            <label className={styles.field}>
              <span>{t("parts.common")}</span>
              <select value={opts.common ?? "cathode"} onChange={(e) => onChange({ ...opts, common: e.target.value === "anode" ? "anode" : "cathode" })}>
                <option value="cathode">{t("parts.commonCathode")}</option>
                <option value="anode">{t("parts.commonAnode")}</option>
              </select>
            </label>
          ) : null}
          {stepper ? (
            <label className={styles.field}>
              <span>{t("parts.gear")}</span>
              <select value={opts.gear ?? "real"} onChange={(e) => onChange({ ...opts, gear: e.target.value === "ideal" ? "ideal" : "real" })}>
                <option value="real">{t("parts.gearReal")}</option>
                <option value="ideal">{t("parts.gearIdeal")}</option>
              </select>
            </label>
          ) : null}
          {load ? (
            <label className={styles.field}>
              <span>{t("parts.power")}</span>
              <select value={opts.power ?? "separate"} onChange={(e) => onChange({ ...opts, power: e.target.value as PowerSource })}>
                {POWER_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {t(`parts.powerSource.${s}`)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {module.load?.perUnitMa ? (
            <label className={styles.field}>
              <span>{t("parts.leds")}</span>
              <input
                type="number"
                min={1}
                max={300}
                value={opts.leds ?? DEFAULT_LEDS}
                onChange={(e) => {
                  const n = Math.round(Number(e.target.value));
                  if (n >= 1 && n <= 300) onChange({ ...opts, leds: n });
                }}
              />
            </label>
          ) : null}
        </fieldset>
      ) : null}
    </div>
  );
}

function SignalPin(props: {
  readonly board: Board;
  readonly signal: ModulePack["signals"][number];
  readonly pin: string;
  readonly choices: readonly PinChoice[];
  readonly partName: (id: string) => string;
  readonly onPin: (pin: string) => void;
}) {
  const { t } = useTranslation("integration");
  const { board, signal, pin, choices } = props;
  const mine = choices.find((c) => c.pin === pin);
  const why = (c: PinChoice) => {
    const r = c.reason;
    switch (r.kind) {
      case "shared":
        return t("parts.why.shared", { parts: r.with.map(props.partName).join(", ") });
      case "taken":
        return t("parts.why.taken", { parts: r.by.map(props.partName).join(", ") });
      case "avoid":
        return r.note ? t("parts.why.avoidNote", { note: r.note }) : t("parts.why.avoid");
      default:
        return t(`parts.why.${r.kind}`);
    }
  };
  const groups: { level: PinChoice["level"]; items: PinChoice[] }[] = (["best", "ok", "avoid", "no"] as const).map((level) => ({ level, items: choices.filter((c) => c.level === level) }));
  return (
    <label className={styles.field}>
      <span>
        {t("parts.pinFor", { signal: signal.name })} · {t(`needs.${signal.needs}`)}
      </span>
      <select value={pin} onChange={(e) => props.onPin(e.target.value)} data-fit={mine && mine.level !== "best" && mine.level !== "ok" ? "no" : undefined}>
        <option value="">{t("parts.choose")}</option>
        {groups
          .filter((g) => g.items.length)
          .map((g) => (
            <optgroup key={g.level} label={t(`parts.level.${g.level}`)}>
              {g.items.map((c) => (
                <option key={c.pin} value={c.pin}>
                  {pinText(board, c.pin)} · {why(c)}
                </option>
              ))}
            </optgroup>
          ))}
      </select>
      {mine ? <span className={styles.fitNote} data-level={mine.level}>{why(mine)}</span> : null}
    </label>
  );
}
