import type { DisplayUpdate, EmulatorAdapter } from "@firmlab/sim-core";
import type { SpiLogEntry } from "@firmlab/sim-core/protocol";
import { virtualCards } from "@firmlab/sim-core/spi";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChoiceGroup } from "@/ui/ChoiceGroup";
import styles from "./emulator.module.css";

// Etapa 27.4: the SPI parts of the emulated ESP32-S3, next to the CPU in the device server: the
// ST7789 display (a canvas), the RC522 reader (a tray of virtual cards) and the MCP3008 (eight
// sliders). Each one shows up when the firmware talks to it, or when the lab is known to use it
// (an RFID lab shows its tray before the first read), and the SPI frames go to a log.

const SPI_LOG_KEEP = 100;
const hex = (bytes: readonly number[]) => bytes.map((b) => b.toString(16).padStart(2, "0")).join(" ");
const CARDS = virtualCards().map((c) => ({ name: c.name, uid: c.uid.map((b) => b.toString(16).toUpperCase().padStart(2, "0")).join(" ") }));

interface DisplayState {
  readonly width: number;
  readonly height: number;
}

/** RGB565 → RGBA into a canvas-sized buffer. */
function blit(rgba: Uint8ClampedArray, width: number, u: DisplayUpdate): void {
  for (let j = 0; j < u.h; j++)
    for (let i = 0; i < u.w; i++) {
      const v = u.pixels[j * u.w + i] ?? 0;
      const k = ((u.y + j) * width + (u.x + i)) * 4;
      rgba[k] = (((v >> 11) & 0x1f) * 255) / 31;
      rgba[k + 1] = (((v >> 5) & 0x3f) * 255) / 63;
      rgba[k + 2] = ((v & 0x1f) * 255) / 31;
      rgba[k + 3] = 255;
    }
}

/** C3.5: the labs with a microSD, and the pin of its chip-select. */
const CARD_LABS: Readonly<Record<string, string>> = { "SEN-06": "10" };
interface CardFile {
  readonly name: string;
  readonly size: number;
  /** Its first KB. */
  readonly base64: string;
}
/** The card's files as the device server tells them (sim-core spi/sd-card.ts); null: not that shape. */
export function cardFiles(json: unknown): readonly CardFile[] | null {
  try {
    const list: unknown = JSON.parse(String(json));
    return Array.isArray(list) && list.every((f) => typeof f?.name === "string" && typeof f.size === "number" && typeof f.base64 === "string") ? (list as CardFile[]) : null;
  } catch {
    return null;
  }
}

const known = (lab: string): ReadonlySet<string> => new Set(lab.startsWith("rfid-lab") ? ["rc522"] : []);

export function useSpiParts(lab: string) {
  const [display, setDisplay] = useState<DisplayState | null>(null);
  const [tft, setTft] = useState<{ on: boolean; sleeping: boolean } | null>(null);
  const [files, setFiles] = useState<readonly CardFile[] | null>(null);
  const [heard, setHeard] = useState<ReadonlySet<string>>(() => known(lab));
  /** The controls' values (a card, the volts), kept across runs and sent to each new session. */
  const inputs = useRef(new Map<string, Record<string, number>>());
  const session = useRef<EmulatorAdapter | null>(null);
  const [log, setLog] = useState<readonly SpiLogEntry[]>([]);
  const buffer = useRef<{ width: number; height: number; rgba: Uint8ClampedArray } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frame = useRef(0);

  const draw = useCallback(() => {
    frame.current = 0;
    const b = buffer.current;
    const ctx = canvasRef.current?.getContext("2d");
    if (!b || !ctx) return;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(b.rgba), b.width, b.height), 0, 0);
  }, []);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  /** Called with each new session, before it boots. */
  const attach = useCallback(
    (adapter: EmulatorAdapter) => {
      session.current = adapter;
      buffer.current = null;
      setDisplay(null);
      setTft(null);
      setFiles(null);
      const cs = CARD_LABS[lab];
      if (cs) adapter.addDevice("sd", "sd-card", { CS: cs }, {});
      setHeard(known(lab));
      setLog([]);
      for (const [id, values] of inputs.current) adapter.deviceInput(id, values);
      adapter.onDisplay((u) => {
        let b = buffer.current;
        if (!b || b.width !== u.width || b.height !== u.height) {
          b = { width: u.width, height: u.height, rgba: new Uint8ClampedArray(u.width * u.height * 4) };
          buffer.current = b;
          setDisplay({ width: u.width, height: u.height });
        }
        blit(b.rgba, b.width, u);
        if (!frame.current) frame.current = requestAnimationFrame(draw);
      });
      adapter.onDevice(({ id, state }) => {
        if (id === "st7789") setTft({ on: state.on === true, sleeping: state.sleeping === true });
        if (id === "sd") setFiles(cardFiles(state["files"]));
      });
      adapter.onSpiLog(({ entries }) => {
        setHeard((prev) => {
          const ids = entries.map((e) => e.id).filter((id): id is string => id !== null && !prev.has(id));
          return ids.length ? new Set([...prev, ...ids]) : prev;
        });
        setLog((prev) => [...prev, ...entries].slice(-SPI_LOG_KEEP));
      });
    },
    [lab, draw],
  );

  const input = useCallback((id: string, values: Readonly<Record<string, number>>) => {
    inputs.current.set(id, { ...inputs.current.get(id), ...values });
    session.current?.deviceInput(id, values);
  }, []);

  // A new canvas (the first frame of a run) draws what is already in the buffer.
  const setCanvas = useCallback(
    (el: HTMLCanvasElement | null) => {
      canvasRef.current = el;
      if (el) draw();
    },
    [draw],
  );

  return { attach, input, display, tft, files, heard, log, setCanvas };
}

/**
 * Where each part hangs on each board (sim-core devices/boards.ts): the DevKitC-1's esp-labs kit
 * and, Etapa 27B.3, the NUCLEO's Arduino connector. Pin names, the same in every language.
 */
const SPI_PINS: Readonly<Record<string, { readonly display: string; readonly mcp3008: string }>> = {
  "esp32-s3-devkitc1": { display: "SPI2, CS GPIO10, D/C GPIO9", mcp3008: "SPI2, CS GPIO21" },
  "nucleo-g474re": { display: "SPI1, CS D10 (PB6), D/C D9 (PC7)", mcp3008: "SPI1, CS D7 (PA8)" },
};

export interface SpiPartsProps {
  readonly parts: ReturnType<typeof useSpiParts>;
  readonly running: boolean;
  /** The board, for the parts' pins in the captions. */
  readonly board?: string;
}

export function SpiParts({ parts, running, board = "esp32-s3-devkitc1" }: SpiPartsProps) {
  const pins = SPI_PINS[board] ?? SPI_PINS["esp32-s3-devkitc1"]!;
  const { t } = useTranslation("emulator");
  const [card, setCard] = useState(-1);
  const [volts, setVolts] = useState<readonly number[]>(() => new Array<number>(8).fill(0));
  const { display, tft, files, heard, log, setCanvas, input: deviceInput } = parts;
  if (!display && !files && !heard.has("rc522") && !heard.has("mcp3008") && log.length === 0) return null;

  return (
    <section className={styles.spiParts} aria-label={t("spi.title")}>
      {display ? (
        <figure className={styles.display}>
          <canvas
            ref={setCanvas}
            width={display.width}
            height={display.height}
            role="img"
            aria-label={t("spi.display", { width: display.width, height: display.height })}
            data-off={tft && (!tft.on || tft.sleeping) ? true : undefined}
          />
          <figcaption>{t(tft && (!tft.on || tft.sleeping) ? "spi.displayOff" : "spi.displayCaption", { pins: pins.display })}</figcaption>
        </figure>
      ) : null}
      {files ? <Card files={files} /> : null}
      {heard.has("rc522") ? (
        <div className={styles.cards}>
          <ChoiceGroup
            label={t("spi.cards")}
            value={String(card)}
            onChange={(key) => {
              const next = Number(key);
              setCard(next);
              deviceInput("rc522", { card: next });
            }}
            choices={[{ key: "-1", label: t("spi.noCard") }, ...CARDS.map((c, i) => ({ key: String(i), label: c.name }))]}
          />
          <p className={styles.modeHint}>
            {card >= 0 ? t("spi.cardOn", { name: CARDS[card]?.name, uid: CARDS[card]?.uid }) : t("spi.cardsHint")}
          </p>
        </div>
      ) : null}
      {heard.has("mcp3008") ? (
        <fieldset className={styles.adc}>
          <legend>{t("spi.mcp3008", { pins: pins.mcp3008 })}</legend>
          {volts.map((v, ch) => (
            <label key={ch} className={styles.analog}>
              <span>{t("spi.channel", { ch, volts: v.toFixed(2) })}</span>
              <input
                type="range"
                min={0}
                max={3.3}
                step={0.01}
                value={v}
                disabled={!running}
                onChange={(e) => {
                  const next = [...volts];
                  next[ch] = Number(e.target.value);
                  setVolts(next);
                  deviceInput("mcp3008", { [`ch${ch}`]: next[ch] ?? 0 });
                }}
              />
            </label>
          ))}
        </fieldset>
      ) : null}
      {log.length > 0 ? (
        <details className={styles.peripherals}>
          <summary>{t("spi.log", { count: log.length })}</summary>
          <ol className={styles.spiLog}>
            {log.slice(-30).map((e, i) => (
              <li key={`${e.at}-${i}`}>
                <code>
                  {t("spi.row", {
                    at: e.at.toFixed(3),
                    host: e.host,
                    id: e.id ?? t("spi.nobody"),
                    count: e.count,
                    out: hex(e.out) + (e.count > e.out.length ? " …" : ""),
                    in: hex(e.in),
                  })}
                </code>
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </section>
  );
}

/** C3.5: what is on the microSD now, as a computer would see it, each file to read and to download. */
function Card({ files }: { readonly files: readonly CardFile[] }) {
  const { t } = useTranslation("emulator");
  return (
    <div className={styles.sdCard}>
      <h4>{t("spi.sd.title")}</h4>
      {files.length === 0 ? <p className={styles.modeHint}>{t("spi.sd.empty")}</p> : null}
      {files.map((f) => {
        const bytes = Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0));
        const whole = bytes.length === f.size;
        // `stream`: a letter of several bytes that the cut split in two is left out
        const text = new TextDecoder().decode(bytes, { stream: true });
        return (
          <details key={f.name}>
            <summary>
              <code>{f.name}</code> {t("spi.sd.size", { count: f.size })}
            </summary>
            <pre>{text}</pre>
            {whole ? (
              // byte by byte as it is on the card
              <a download={f.name} href={`data:application/octet-stream;base64,${f.base64}`}>
                {t("spi.sd.download", { name: f.name })}
              </a>
            ) : (
              <p className={styles.modeHint}>{t("spi.sd.cut", { count: bytes.length })}</p>
            )}
          </details>
        );
      })}
      <p className={styles.modeHint}>{t("spi.sd.note")}</p>
    </div>
  );
}
