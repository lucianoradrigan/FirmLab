import { useQuery } from "@tanstack/react-query";
import { type ComponentType, useState } from "react";
import { Link } from "react-router";
import { type BlockId, blockOf, BLOCKS, POWER_PARTS, type PowerBlock, SAFETY, SOURCES } from "@/domain/power/blocks";
import page from "@/features/chip/pages/page.module.css";
import { useModuleText } from "@/features/integration/module-text";
import { loadCircuit } from "@/platform/circuit-registry";
import { loadPowerProgram, powerProgramPath } from "@/platform/power-programs";
import { BackBar } from "@/ui/BackBar";
import { ChoiceGroup } from "@/ui/ChoiceGroup";
import { Icon } from "@/ui/Icon";
import circuits from "../Circuits.module.css";
import { CircuitSheet } from "../CircuitSheet";
import { AdcLab, BalanceLabView, ChargeLab, FastLab, LinearLab } from "./labs-charge";
import { NodeLab, ProtectLab, QiLabView } from "./labs-use";
import { useLab } from "./parts";
import styles from "./Power.module.css";

const LABS: Readonly<Record<BlockId, ComponentType>> = { adc: AdcLab, charge: ChargeLab, linear: LinearLab, fast: FastLab, balance: BalanceLabView, protect: ProtectLab, qi: QiLabView, node: NodeLab };
/** How many short points explain each block. */
const IDEAS = [1, 2, 3] as const;

/** Every power page carries it: this is design and simulation. */
function Safety() {
  const { t } = useLab();
  return (
    <aside className={styles.safety} aria-labelledby="power-safety">
      <h2 id="power-safety">
        <Icon name="warning" size={18} /> {t("power.safety.title")}
      </h2>
      <ul>
        {SAFETY.map((k) => (
          <li key={k}>{t(`power.safety.${k}`)}</li>
        ))}
      </ul>
    </aside>
  );
}

/** #/circuits/power: the eight blocks, in order. */
export function PowerHome() {
  const { t } = useLab();
  return (
    <div className={page.page}>
      <div className={page.tight}>
        <BackBar to="/circuits" back={t("minimal.crumb")} section={t("minimal.crumb")} current={t("power.title")} />
        <header className={page.hero}>
          <h1 className={page.title}>{t("power.title")}</h1>
          <p className={page.lead}>{t("power.lead")}</p>
          <p className={styles.review}>{t("power.review")}</p>
        </header>
      </div>
      <Safety />
      <ol className={`${circuits.cards} ${styles.cards}`}>
        {BLOCKS.map((b) => (
          <li key={b.id}>
            <h2>
              <Link to={`/circuits/power/${b.id}`}>{t(`power.${b.id}.title`)}</Link>
            </h2>
            <p>{t(`power.${b.id}.card`)}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** #/circuits/power/<block>: the calculation, the curve, the schematic and the program of a block. */
export function PowerBlockPage({ block }: { readonly block: PowerBlock & { readonly id: BlockId } }) {
  const { t } = useLab();
  const at = BLOCKS.findIndex((b) => b.id === block.id);
  const [before, after] = [BLOCKS[at - 1], BLOCKS[at + 1]];
  const LabView = LABS[block.id];
  return (
    <div className={page.page}>
      <div className={page.tight}>
        <BackBar to="/circuits/power" back={t("power.title")} section={t("power.title")} current={t(`power.${block.id}.title`)} />
        <header className={page.hero}>
          <p className={page.kicker}>{t("power.block", { n: at + 1, of: BLOCKS.length })}</p>
          <h1 className={page.title}>{t(`power.${block.id}.title`)}</h1>
          <p className={page.lead}>{t(`power.${block.id}.lead`)}</p>
          <p className={styles.review}>{t("power.review")}</p>
        </header>
      </div>
      <Safety />
      <section aria-labelledby="ideas" className={page.tight}>
        <h2 id="ideas" className={page.h2}>
          {t("power.ideas")}
        </h2>
        <ul className={styles.ideas}>
          {IDEAS.map((k) => (
            <li key={k}>{t(`power.${block.id}.idea${k}`)}</li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="lab" className={page.tight}>
        <h2 id="lab" className={page.h2}>
          {t("power.try")}
        </h2>
        <LabView />
        <p className={page.note}>{t(`power.${block.id}.model`)}</p>
      </section>
      <Sheets block={block} />
      <Program block={block.id} />
      <Parts block={block.id} />
      <section aria-labelledby="sources" className={page.tight}>
        <h2 id="sources" className={page.h2}>
          {t("minimal.sources")}
        </h2>
        <ul className={circuits.sources}>
          {block.sources.map((s) => (
            <li key={s}>
              <a href={SOURCES[s].url} target="_blank" rel="noopener noreferrer">
                {SOURCES[s].title}
              </a>
            </li>
          ))}
        </ul>
      </section>
      <nav className={styles.next} aria-label={t("power.blocks")}>
        {before ? <Link to={`/circuits/power/${before.id}`}>← {t(`power.${before.id}.title`)}</Link> : <span />}
        {after ? <Link to={`/circuits/power/${after.id}`}>{t(`power.${after.id}.title`)} →</Link> : null}
      </nav>
    </div>
  );
}

function Sheets({ block }: { readonly block: PowerBlock }) {
  const { t } = useLab();
  const [which, setWhich] = useState(block.circuits[0] ?? "");
  const circuit = useQuery({ queryKey: ["circuit", which], queryFn: () => loadCircuit(which), staleTime: Number.POSITIVE_INFINITY });
  return (
    <section aria-labelledby="sheet" className={page.tight}>
      <h2 id="sheet" className={page.h2}>
        {t("minimal.sheet.title")}
      </h2>
      <p>{t(`power.sheets.${which}`)}</p>
      {block.circuits.length > 1 ? <ChoiceGroup label={t("minimal.sheet.which")} choices={block.circuits.map((c) => ({ key: c, label: t(`power.sheetNames.${c}`) }))} value={which} onChange={setWhich} /> : null}
      {circuit.data ? <CircuitSheet key={which} circuit={circuit.data} /> : null}
      <p className={page.note}>{t("minimal.review")}</p>
    </section>
  );
}

function Program({ block }: { readonly block: BlockId }) {
  const { t } = useLab();
  const source = useQuery({ queryKey: ["power-program", block], queryFn: () => loadPowerProgram(block), staleTime: Number.POSITIVE_INFINITY });
  return (
    <section aria-labelledby="program" className={page.tight}>
      <h2 id="program" className={page.h2}>
        {t("power.program.title")}
      </h2>
      <p>{t(`power.${block}.program`)}</p>
      {/* eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- focusable so keyboard users can scroll it */}
      <pre className={styles.code} tabIndex={0} role="region" aria-label={t("power.program.code")} dir="ltr">
        <code>{source.data ?? ""}</code>
      </pre>
      <p className={page.note}>{t("power.program.where", { path: powerProgramPath(block) })}</p>
    </section>
  );
}

/** The parts of the catalogue that do this, each with its own program and simulation. */
function Parts({ block }: { readonly block: BlockId }) {
  const { t } = useLab();
  const text = useModuleText();
  return (
    <section aria-labelledby="parts" className={page.tight}>
      <h2 id="parts" className={page.h2}>
        {t("power.parts")}
      </h2>
      <ul className={circuits.sources}>
        {POWER_PARTS.filter((id) => blockOf(id) === block).map((id) => (
          <li key={id}>
            <Link to={`/parts/${id}`}>{text.name(id)}</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
