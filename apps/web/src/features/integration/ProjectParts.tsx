import type { ModulePack } from "@firmlab/pack-schema/module";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { Board } from "@/domain/board";
import { newId, type Part, POWER_SOURCES, type PowerSource } from "@/domain/integration";
import { addressOf, DEFAULT_LEDS, pinFits, usablePins } from "@/domain/project-wiring";
import { catalog, moduleList } from "@/platform/module-registry";
import styles from "./Integration.module.css";
import { useModuleText } from "./module-text";

const hex = (n: number) => `0x${n.toString(16).toUpperCase().padStart(2, "0")}`;

/** The project's parts: add one from the catalogue to a board, then give each of its signals a pin. */
export function ProjectParts(props: {
  readonly boards: readonly Board[];
  readonly parts: readonly Part[];
  readonly names: ReadonlyMap<string, string>;
  readonly onChange: (parts: Part[]) => void;
}) {
  const { t } = useTranslation("integration");
  const text = useModuleText();
  const modules = moduleList();
  const [pick, setPick] = useState(modules[0]?.id ?? "");
  const [on, setOn] = useState("");
  const { boards, parts, onChange } = props;
  const target = boards.find((b) => b.id === on) ?? boards[0];
  const set = (id: string, change: Partial<Part>) => onChange(parts.map((p) => (p.id === id ? { ...p, ...change } : p)));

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
                  <select value={part.board} onChange={(e) => set(part.id, { board: e.target.value, pins: {} })}>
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
              {module && board ? (
                <div className={styles.pins}>
                  {module.signals.map((s) => (
                    <SignalPin
                      key={s.name}
                      board={board}
                      signal={s}
                      pin={part.pins[s.name] ?? ""}
                      onPin={(pin) => set(part.id, { pins: { ...part.pins, [s.name]: pin } })}
                    />
                  ))}
                  {module.i2c ? (
                    <label className={styles.field}>
                      <span>{t("parts.address")}</span>
                      <select
                        value={addressOf(part, module)}
                        onChange={(e) => set(part.id, { address: Number(e.target.value) })}
                      >
                        {module.i2c.addresses.map((a) => (
                          <option key={a} value={a}>
                            {hex(a)}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
      {boards.length && target ? (
        <form
          className={styles.newForm}
          onSubmit={(e) => {
            e.preventDefault();
            if (catalog.module(pick)) onChange([...parts, { id: newId(), module: pick, board: target.id, pins: {} }]);
          }}
        >
          <label className={styles.field}>
            <span>{t("parts.part")}</span>
            <select value={pick} onChange={(e) => setPick(e.target.value)}>
              {(["input", "sensor", "actuator", "display", "peripheral"] as const).map((kind) => (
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
          <button type="submit" className={styles.secondary}>
            {t("parts.add")}
          </button>
        </form>
      ) : (
        <p className={styles.empty}>{t("parts.noBoards")}</p>
      )}
    </section>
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
  if (!divider && !shifter && !load && !module.safety) return null;
  return (
    <div className={styles.partSetup}>
      {module.safety ? (
        <ul className={styles.safety} aria-label={t("parts.safety")}>
          {module.safety.map((s) => (
            <li key={s.en}>{s[lang]}</li>
          ))}
        </ul>
      ) : null}
      {divider || shifter || load ? (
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
  readonly onPin: (pin: string) => void;
}) {
  const { t } = useTranslation("integration");
  const { board, signal, pin } = props;
  const mcu = catalog.mcu(board.mcu);
  const fit = pin ? pinFits(board, mcu, pin, signal.needs) : null;
  const label = (p: string) => board.pinLabels[p] ?? p;
  return (
    <label className={styles.field}>
      <span>
        {t("parts.pinFor", { signal: signal.name })} · {t(`needs.${signal.needs}`)}
      </span>
      <select value={pin} onChange={(e) => props.onPin(e.target.value)} data-fit={fit ?? undefined}>
        <option value="">{t("parts.choose")}</option>
        {usablePins(board).map((p) => {
          const f = pinFits(board, mcu, p, signal.needs);
          return (
            <option key={p} value={p}>
              {label(p) === p ? p : `${label(p)} (${p})`}
              {f === "yes" ? "" : ` · ${t(`parts.fit.${f}`)}`}
            </option>
          );
        })}
      </select>
      {fit && fit !== "yes" ? <span className={styles.fitNote}>{t(`parts.fit.${fit}`)}</span> : null}
    </label>
  );
}
