import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SimulationSupportNote } from "@/features/board/SimulationSupportNote";
import { MCUS } from "@/platform/mcu-registry";
import { Button } from "@/ui/Button";
import type { KitBoard } from "./draft";
import { SelectField, TextField } from "./Fields";
import { issuesOf, issueText } from "./issues";
import type { StepProps } from "./step-props";
import styles from "./wizard.module.css";

type Toolchain = NonNullable<KitBoard["toolchains"]>[number];
const SUPPORT = ["ok", "partial", "blocks", "missing"] as const;

const freshToolchain = (kind: Toolchain["kind"]): Toolchain =>
  kind === "pio-arduino" ? { kind, board: "" } : kind === "esp-idf" ? { kind, target: "" } : { kind };

/** How the board's firmware is built, and how it runs in an emulator (only what was tried counts). */
export function StepFirmware({ draft, setBoard, issues }: StepProps) {
  const { t } = useTranslation("kit");
  const { own } = issuesOf(issues, "firmware");
  const b = draft.board;
  const mcu = MCUS.get(b.mcu);
  const toolchains = b.toolchains ?? [];
  const consoles = (b.onboard ?? []).flatMap((o) => (o.kind === "console" ? [o.peripheral] : []));
  const emu = b.emulator;
  const setTool = (i: number, tc: Toolchain) => setBoard((x) => ({ ...x, toolchains: (x.toolchains ?? []).map((y, j) => (j === i ? tc : y)) }));
  const peripherals = Object.entries(emu?.peripherals ?? {});
  return (
    <div className={styles.stack}>
      <fieldset className={styles.group}>
        <legend>{t("firmware.toolchains")}</legend>
        {toolchains.map((tc, i) => (
          <div key={i} className={styles.row}>
            <SelectField
              label={t("firmware.kind")}
              value={tc.kind}
              options={(["pio-arduino", "esp-idf", "stm32-hal"] as const).map((k) => ({ value: k, label: t(`firmware.kinds.${k}`) }))}
              onChange={(kind) => setTool(i, freshToolchain(kind))}
            />
            {tc.kind === "pio-arduino" ? <TextField label={t("firmware.pioBoard")} value={tc.board} onChange={(board) => setTool(i, { ...tc, board })} /> : null}
            {tc.kind === "esp-idf" ? <TextField label={t("firmware.target")} value={tc.target} onChange={(target) => setTool(i, { ...tc, target })} /> : null}
            {tc.kind === "stm32-hal" ? <TextField label={t("firmware.linker")} value={tc.linker ?? ""} onChange={(linker) => setTool(i, { ...tc, linker })} /> : null}
            <Button onClick={() => setBoard((x) => ({ ...x, toolchains: (x.toolchains ?? []).filter((_, j) => j !== i) }))}>{t("remove")}</Button>
          </div>
        ))}
        <Button onClick={() => setBoard((x) => ({ ...x, toolchains: [...(x.toolchains ?? []), freshToolchain(mcu?.family === "STM32" ? "stm32-hal" : "pio-arduino")] }))}>
          {t("firmware.addToolchain")}
        </Button>
      </fieldset>

      <fieldset className={styles.group}>
        <legend>{t("firmware.emulator")}</legend>
        <SimulationSupportNote board={{ mcu: b.mcu, emulator: b.emulator }} />
        {mcu?.emulator ? (
          <p className={styles.hint}>{t("firmware.emulatorHint", { mcu: mcu.name, engine: mcu.emulator.engine })}</p>
        ) : (
          <p className={styles.hint}>{t("firmware.noEmulator", { mcu: mcu?.name ?? b.mcu })}</p>
        )}
        {emu ? (
          <>
            <div className={styles.row}>
              <TextField label={t("firmware.engine")} value={emu.engine} onChange={(engine) => setBoard((x) => (x.emulator ? { ...x, emulator: { ...x.emulator, engine } } : x))} />
              <SelectField
                label={t("firmware.console")}
                value={emu.console}
                options={[{ value: "", label: "—" }, ...consoles.map((c) => ({ value: c, label: c }))]}
                onChange={(console) => setBoard((x) => (x.emulator ? { ...x, emulator: { ...x.emulator, console } } : x))}
              />
            </div>
            <p className={styles.hint}>{t("firmware.tested")}</p>
            {peripherals.map(([name, status]) => (
              <div key={name} className={styles.row}>
                <code>{name}</code>
                <SelectField
                  label={t("firmware.status")}
                  value={status}
                  options={SUPPORT.map((s) => ({ value: s, label: t(`firmware.support.${s}`) }))}
                  onChange={(v) => setBoard((x) => (x.emulator ? { ...x, emulator: { ...x.emulator, peripherals: { ...x.emulator.peripherals, [name]: v } } } : x))}
                />
              </div>
            ))}
            <AddPeripheral
              onAdd={(name) => setBoard((x) => (x.emulator ? { ...x, emulator: { ...x.emulator, peripherals: { ...x.emulator.peripherals, [name]: "partial" } } } : x))}
            />
            <Button
              onClick={() =>
                setBoard((x) => {
                  const { emulator: _, ...rest } = x;
                  return rest;
                })
              }
            >
              {t("firmware.noEmulation")}
            </Button>
          </>
        ) : mcu?.emulator ? (
          <Button
            onClick={() =>
              setBoard((x) => ({
                ...x,
                emulator: { engine: mcu.emulator?.engine ?? "", console: consoles[0] ?? "", peripherals: { uart: "partial", gpio: "partial" } },
              }))
            }
          >
            {t("firmware.addEmulator")}
          </Button>
        ) : null}
        {own.map((issue, i) => (
          <p key={i} className={styles.error}>
            {issueText(t, issue)}
          </p>
        ))}
      </fieldset>
    </div>
  );
}

function AddPeripheral({ onAdd }: { onAdd: (name: string) => void }) {
  const { t } = useTranslation("kit");
  const [name, setName] = useState("");
  const clean = name.trim().toLowerCase();
  const valid = /^[a-z][a-z0-9_]*$/.test(clean);
  return (
    <div className={styles.row}>
      <TextField label={t("firmware.addPeripheral")} hint={t("firmware.addPeripheralHint")} value={name} onChange={setName} />
      <Button
        disabled={!valid}
        onClick={() => {
          onAdd(clean);
          setName("");
        }}
      >
        {t("firmware.addPeripheralButton")}
      </Button>
    </div>
  );
}
