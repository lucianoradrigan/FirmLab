import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { strToU8, zipSync } from "three/addons/libs/fflate.module.js";
import { diffLines, diffSize } from "@/domain/codegen/diff";
import { linesUsing } from "@/domain/connections/code-lines";
import { generateProject, projectFiles } from "@/domain/codegen/generate";
import { codegenFrameworks } from "@/domain/codegen/plan";
import { PROJECT_LAB, runnerFiles } from "@/domain/codegen/runner";
import type { GeneratedBoard, Sources } from "@/domain/codegen/types";
import { type BuildResult, buildFirmware, RunnerError } from "@/domain/emulator/runner-api";
import type { ProjectState } from "@/domain/integration";
import { settingsStore, useSettings } from "@/features/settings/settings-store";
import { loadSources } from "@/platform/codegen-sources";
import { catalog } from "@/platform/module-registry";
import styles from "./Integration.module.css";
import { useModuleText } from "./module-text";

// Etapa 20.4: the complete project of each board, generated from the project. The generator writes
// its own files: the student's code changes only when they press «Use», after seeing the diff.

const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "proyecto";

function save(name: string, files: Readonly<Record<string, string>>) {
  const zip = zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
  const url = URL.createObjectURL(new Blob([zip.slice()], { type: "application/zip" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name}.zip`;
  a.click();
  URL.revokeObjectURL(url);
}

export function GeneratedCode(props: {
  readonly name: string;
  readonly state: ProjectState;
  readonly board: string;
  readonly code: string;
  readonly onUse: (code: string) => void;
  /** Etapa 26.4: the words that name the chosen part's or net's pins: their lines are listed. */
  readonly words?: readonly string[];
}) {
  const { t } = useTranslation("integration");
  const moduleText = useModuleText();
  const [open, setOpen] = useState(false);
  const [sources, setSources] = useState<Sources | null>(null);
  const [file, setFile] = useState("");
  const [build, setBuild] = useState<{ busy: boolean; result?: BuildResult; error?: string }>({ busy: false });
  // Etapa 22: the framework of each board, remembered in the settings; none = the board's own.
  const { projectFrameworks } = useSettings();
  const boardPack = catalog.board(props.board);
  const options = boardPack ? codegenFrameworks(boardPack) : [];
  useEffect(() => {
    if (open && !sources) void loadSources().then(setSources);
  }, [open, sources]);
  const result = useMemo(
    () =>
      sources
        ? generateProject(props.state, catalog, sources, { name: props.name, moduleText: (m) => moduleText.name(m.id), frameworks: projectFrameworks })
        : null,
    [sources, props.state, props.name, moduleText, projectFrameworks],
  );
  const gen: GeneratedBoard | undefined = result?.ok ? result.boards.find((b) => b.board === props.board) : undefined;
  const path = gen && file in gen.files ? file : (gen?.main ?? "");
  const diff = useMemo(() => (gen ? diffLines(props.code, gen.files[gen.main] ?? "") : []), [gen, props.code]);
  const size = diffSize(diff);
  const used = useMemo(() => (gen && props.words?.length ? linesUsing(gen.files, props.words) : []), [gen, props.words]);
  const forRunner = gen ? runnerFiles(gen) : null;

  const compile = async () => {
    if (!gen || !forRunner) return;
    setBuild({ busy: true });
    try {
      setBuild({ busy: false, result: await buildFirmware({ board: gen.board, lab: PROJECT_LAB, files: forRunner }) });
    } catch (e) {
      setBuild({ busy: false, error: e instanceof RunnerError ? e.reason : "failed" });
    }
  };

  return (
    <details className={styles.generated} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{t("gen.title")}</summary>
      <p className={styles.muted}>{t("gen.hint")}</p>
      {used.length ? (
        <div className={styles.usedBy}>
          <p>{t("gen.usedBy", { count: used.length })}</p>
          <ol>
            {used.map((l) => (
              <li key={`${l.file}:${l.line}`}>
                <button type="button" className={styles.linkish} onClick={() => setFile(l.file)}>
                  {l.file}:{l.line}
                </button>{" "}
                <code dir="ltr">{l.text}</code>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      {!result && open && <p role="status">{t("gen.loading")}</p>}
      {result && !result.ok && (
        <div role="alert">
          <p>{t("gen.blocked")}</p>
          <ul>
            {result.errors.map((e) => (
              <li key={e}>
                <code>{e}</code>
              </li>
            ))}
          </ul>
        </div>
      )}
      {result?.ok && !gen && <p>{t("gen.unsupported")}</p>}
      {gen && result?.ok && (
        <>
          <div className={styles.fileRow}>
            {options.length > 1 && (
              <label className={styles.field}>
                <span>{t("gen.framework")}</span>
                <select
                  value={projectFrameworks[props.board] ?? options[0]}
                  onChange={(e) => {
                    const fw = options.find((o) => o === e.target.value);
                    if (fw) settingsStore.change("projectFrameworks", { ...settingsStore.get().projectFrameworks, [props.board]: fw });
                    setBuild({ busy: false });
                    setFile("");
                  }}
                >
                  {options.map((o) => (
                    <option key={o} value={o}>
                      {t(`gen.frameworks.${o}`)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className={styles.field}>
              <span>{t("gen.file")}</span>
              <select value={path} onChange={(e) => setFile(e.target.value)}>
                {Object.keys(gen.files).sort().map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className={styles.secondary} onClick={() => save(`${slug(props.name)}-${gen.dir}`, gen.files)}>
              {t("gen.zipBoard")}
            </button>
            <button type="button" className={styles.secondary} onClick={() => save(slug(props.name), projectFiles(props.name, result.boards))}>
              {t("gen.zipProject")}
            </button>
            {forRunner && (
              <button type="button" className={styles.secondary} disabled={build.busy} onClick={() => void compile()}>
                {build.busy ? t("gen.building") : t("gen.build")}
              </button>
            )}
          </div>
          {build.result && (
            <p role="status" className={build.result.ok ? styles.ok : undefined}>
              {build.result.ok ? t("gen.built", { ms: build.result.ms }) : t("gen.buildFailed", { n: build.result.diagnostics.length })}
            </p>
          )}
          {build.error && <p role="alert">{t("gen.buildError", { reason: build.error })}</p>}
          {gen.notes.length > 0 && (
            <ul className={styles.notes}>
              {gen.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
          <figure className={styles.code}>
            <figcaption>{path}</figcaption>
            <pre dir="ltr">
              <code>{gen.files[path]}</code>
            </pre>
          </figure>
          <h4>{t("gen.diffTitle", { file: gen.main })}</h4>
          <p>{size.add + size.del === 0 ? t("gen.same") : t("gen.diffSize", { add: size.add, del: size.del })}</p>
          {size.add + size.del > 0 && (
            <>
              <figure className={styles.code}>
                <pre dir="ltr" aria-label={t("gen.diffLabel")}>
                  <code>
                    {diff.map((d, i) => (
                      <span key={i} className={d.op === "add" ? styles.diffAdd : d.op === "del" ? styles.diffDel : undefined}>
                        {d.op === "add" ? "+ " : d.op === "del" ? "- " : "  "}
                        {d.text}
                        {"\n"}
                      </span>
                    ))}
                  </code>
                </pre>
              </figure>
              <button type="button" className={styles.secondary} onClick={() => props.onUse(gen.files[gen.main] ?? "")}>
                {t("gen.use")}
              </button>
            </>
          )}
        </>
      )}
    </details>
  );
}
