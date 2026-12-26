import type { KiCadViewer } from "@wayrisignals/kicad-webview/lite";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { resolvedTheme, useTheme } from "@/lib/theme";
import { Button, ButtonRow } from "@/ui/Button";
import styles from "./visual.module.css";

const COPPER = ["F.Cu", "B.Cu"] as const;
type Copper = "both" | (typeof COPPER)[number];

/** The layers a choice of copper leaves on: everything else stays as it is. */
export const layersFor = (all: readonly string[], copper: Copper): string[] =>
  all.filter((l) => copper === "both" || l === copper || !(COPPER as readonly string[]).includes(l));

/**
 * The step's project in an interactive viewer (KiCad WebView, @wayrisignals/kicad-webview): zoom,
 * layers and nets, drawn in the browser from the same ZIP the reader can download. Its code loads
 * on request only. KiCad's own pictures stay the reference: the viewer uses another typeface.
 */
export function BoardViewer({ zip, file, net }: { zip: string; file: "board" | "schematic"; net: string | undefined }) {
  const { t } = useTranslation("pcb");
  const [open, setOpen] = useState(false);
  return open ? (
    <OpenViewer zip={zip} file={file} net={net} />
  ) : (
    <Button onClick={() => setOpen(true)}>{t(`visual.viewer.open.${file}`)}</Button>
  );
}

function OpenViewer({ zip, file, net }: { zip: string; file: "board" | "schematic"; net: string | undefined }) {
  const { t } = useTranslation("pcb");
  const theme = resolvedTheme(useTheme());
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<KiCadViewer | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [nets, setNets] = useState<readonly string[]>([]);
  const [chosen, setChosen] = useState("");
  const [copper, setCopper] = useState<Copper>("both");
  const [layers, setLayers] = useState<readonly string[]>([]);

  useEffect(() => {
    const mount = host.current;
    if (!mount) return;
    const stop = new AbortController();
    let made: KiCadViewer | null = null;
    void (async () => {
      try {
        const [{ KiCadViewer }, response] = await Promise.all([
          import("@wayrisignals/kicad-webview/lite"),
          fetch(zip, { signal: stop.signal }),
        ]);
        if (!response.ok) throw new Error(`${zip}: ${response.status}`);
        const bytes = await response.arrayBuffer();
        if (stop.signal.aborted) return;
        made = new KiCadViewer(mount, { theme, inspectOnSelect: false });
        viewer.current = made;
        await made.loadArchive(bytes, { signal: stop.signal });
        const wanted = file === "board" ? ".kicad_pcb" : ".kicad_sch";
        const path = made.getFiles().find((f) => f.path.endsWith(wanted))?.path;
        if (path && path !== made.path) await made.openFile(path, { signal: stop.signal });
        if (stop.signal.aborted) return;
        const names = [...new Set(made.getNets().map((n) => n.name))].filter(Boolean).sort();
        setNets(names);
        setLayers(made.getLayers());
        if (net && names.includes(net)) {
          made.selectNet(net);
          setChosen(net);
        }
        setState("ready");
      } catch {
        if (!stop.signal.aborted) setState("failed");
      }
    })();
    return () => {
      stop.abort();
      viewer.current = null;
      made?.dispose();
    };
    // A theme change is applied below, without loading the project again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zip, file, net]);

  useEffect(() => {
    viewer.current?.setTheme(theme);
  }, [theme]);

  const pickNet = (name: string) => {
    setChosen(name);
    if (name) viewer.current?.selectNet(name, { locate: true });
    else viewer.current?.clearSelection();
  };
  const pickCopper = (c: Copper) => {
    setCopper(c);
    viewer.current?.setLayers(layersFor(layers, c));
  };

  return (
    <section className={styles.viewer} aria-label={t("visual.viewer.name")}>
      {state === "ready" ? (
        <div className={styles.viewerControls}>
          {file === "board" ? (
            <ButtonRow role="group" aria-label={t("visual.viewer.copper")}>
              {(["both", ...COPPER] as const).map((c) => (
                <Button key={c} pressed={copper === c} onClick={() => pickCopper(c)}>
                  {t(`visual.viewer.layers.${c === "F.Cu" ? "front" : c === "B.Cu" ? "back" : "both"}`)}
                </Button>
              ))}
            </ButtonRow>
          ) : null}
          <label>
            {t("visual.viewer.net")}{" "}
            <select value={chosen} onChange={(e) => pickNet(e.target.value)}>
              <option value="">{t("visual.viewer.noNet")}</option>
              {nets.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <Button onClick={() => viewer.current?.fit()}>{t("visual.viewer.fit")}</Button>
        </div>
      ) : null}
      {state === "loading" ? <p role="status">{t("visual.viewer.loading")}</p> : null}
      {state === "failed" ? <p role="alert">{t("visual.viewer.failed")}</p> : null}
      <div ref={host} className={styles.viewerHost} data-state={state} lang="en" />
      {state === "ready" ? <p className={styles.note}>{t("visual.viewer.note")}</p> : null}
    </section>
  );
}
