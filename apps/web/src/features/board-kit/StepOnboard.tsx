import { useTranslation } from "react-i18next";
import { Button } from "@/ui/Button";
import type { KitBoard } from "./draft";
import { NumberField, SelectField, TextField } from "./Fields";
import { issuesOf, issueText } from "./issues";
import type { StepProps } from "./step-props";
import styles from "./wizard.module.css";

type Item = NonNullable<KitBoard["onboard"]>[number];
type Kind = Item["kind"];
const KINDS: readonly Kind[] = ["led", "button", "console", "sensor", "crystal"];

const fresh = (kind: Kind): Item => {
  switch (kind) {
    case "led":
      return { kind, pin: "", active: "high" };
    case "button":
      return { kind, pin: "", pull: "up", active: "low" };
    case "console":
      return { kind, peripheral: "", tx: "", rx: "", via: "usb-uart" };
    case "sensor":
      return { kind, name: "", bus: "i2c", pins: [] };
    case "crystal":
      return { kind, frequency_hz: 40_000_000 };
  }
};

const pinList = (v: string) => v.split(",").map((p) => p.trim().toUpperCase()).filter(Boolean);

/** LEDs, buttons, the console UART, crystals and sensors, each with the pins it uses. */
export function StepOnboard({ draft, setBoard, issues }: StepProps) {
  const { t } = useTranslation("kit");
  const { own } = issuesOf(issues, "onboard");
  const items = draft.board.onboard ?? [];
  const errOf = (i: number) => {
    const issue = own.find((x) => x.field.startsWith(`onboard.${i}`));
    return issue ? issueText(t, issue) : undefined;
  };
  const set = (i: number, item: Item) =>
    setBoard((b) => ({ ...b, onboard: (b.onboard ?? []).map((x, j) => (j === i ? item : x)) }));
  const active = [
    { value: "high" as const, label: t("onboard.high") },
    { value: "low" as const, label: t("onboard.low") },
  ];

  return (
    <div className={styles.stack}>
      <p className={styles.hint}>{t("onboard.intro")}</p>
      {items.map((item, i) => (
        <fieldset key={i} className={styles.group} data-invalid={errOf(i) ? true : undefined}>
          <legend>{t(`onboard.kinds.${item.kind}`)}</legend>
          <div className={styles.row}>
            {item.kind === "led" ? (
              <>
                <TextField label={t("onboard.label")} value={item.label ?? ""} onChange={(label) => set(i, { ...item, label })} />
                <TextField label={t("onboard.pin")} value={item.pin} onChange={(pin) => set(i, { ...item, pin: pin.toUpperCase() })} />
                <SelectField label={t("onboard.active")} value={item.active} options={active} onChange={(v) => set(i, { ...item, active: v })} />
                <TextField label={t("onboard.color")} value={item.color ?? ""} onChange={(color) => set(i, { ...item, color })} />
                <TextField label={t("onboard.protocol")} hint={t("onboard.protocolHint")} value={item.protocol ?? ""} onChange={(protocol) => set(i, { ...item, protocol })} />
              </>
            ) : null}
            {item.kind === "button" ? (
              <>
                <TextField label={t("onboard.label")} value={item.label ?? ""} onChange={(label) => set(i, { ...item, label })} />
                <TextField label={t("onboard.pin")} value={item.pin} onChange={(pin) => set(i, { ...item, pin: pin.toUpperCase() })} />
                <SelectField
                  label={t("onboard.pull")}
                  value={item.pull}
                  options={(["up", "down", "none"] as const).map((v) => ({ value: v, label: t(`onboard.pulls.${v}`) }))}
                  onChange={(pull) => set(i, { ...item, pull })}
                />
                <SelectField label={t("onboard.active")} value={item.active} options={active} onChange={(v) => set(i, { ...item, active: v })} />
              </>
            ) : null}
            {item.kind === "console" ? (
              <>
                <TextField label={t("onboard.peripheral")} hint={t("onboard.peripheralHint")} value={item.peripheral} onChange={(v) => set(i, { ...item, peripheral: v.toUpperCase() })} />
                <TextField label={t("onboard.tx")} value={item.tx} onChange={(v) => set(i, { ...item, tx: v.toUpperCase() })} />
                <TextField label={t("onboard.rx")} value={item.rx} onChange={(v) => set(i, { ...item, rx: v.toUpperCase() })} />
                <SelectField
                  label={t("onboard.via")}
                  value={item.via}
                  options={(["usb-uart", "native-usb", "header"] as const).map((v) => ({ value: v, label: t(`onboard.vias.${v}`) }))}
                  onChange={(via) => set(i, { ...item, via })}
                />
              </>
            ) : null}
            {item.kind === "sensor" ? (
              <>
                <TextField label={t("onboard.name")} value={item.name} onChange={(name) => set(i, { ...item, name })} />
                <SelectField
                  label={t("onboard.bus")}
                  value={item.bus}
                  options={(["i2c", "spi", "uart", "analog", "gpio"] as const).map((v) => ({ value: v, label: t(`onboard.buses.${v}`) }))}
                  onChange={(bus) => set(i, { ...item, bus })}
                />
                <TextField label={t("onboard.pins")} hint={t("onboard.pinsHint")} value={item.pins.join(", ")} onChange={(v) => set(i, { ...item, pins: pinList(v) })} />
                <TextField label={t("onboard.address")} value={item.address ?? ""} onChange={(address) => set(i, { ...item, address })} />
              </>
            ) : null}
            {item.kind === "crystal" ? (
              <NumberField label={t("onboard.frequency")} value={item.frequency_hz} onChange={(frequency_hz) => set(i, { ...item, frequency_hz })} />
            ) : null}
          </div>
          {errOf(i) ? <p className={styles.error}>{errOf(i)}</p> : null}
          <Button onClick={() => setBoard((b) => ({ ...b, onboard: (b.onboard ?? []).filter((_, j) => j !== i) }))}>{t("remove")}</Button>
        </fieldset>
      ))}
      <div className={styles.adds}>
        {KINDS.map((kind) => (
          <Button key={kind} onClick={() => setBoard((b) => ({ ...b, onboard: [...(b.onboard ?? []), fresh(kind)] }))}>
            {t("onboard.add", { kind: t(`onboard.kinds.${kind}`) })}
          </Button>
        ))}
      </div>
    </div>
  );
}
