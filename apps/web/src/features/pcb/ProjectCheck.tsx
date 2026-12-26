import { useMutation } from "@tanstack/react-query";
import { type DragEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { describeCheck } from "@/domain/assistant/screen";
import { usePublishScreen } from "@/features/assistant/screen-context";
import { Button, ButtonRow } from "@/ui/Button";
import { ApiError, type CheckReport, checkProject } from "./api";
import { dynamicT } from "./i18n";
import { ReportSummary, ReportView } from "./ReportView";
import styles from "./pcb.module.css";

export interface SampleProject {
  readonly name: string;
  readonly label: string;
  readonly zip: string;
}

/**
 * Upload a zipped KiCad project; the API runs KiCad 10's own ERC and DRC (with the schematic-parity
 * check) and the report comes back explained. Nothing is stored on the server. Shown inside
 * <NeedsApi>, on the check page and at the end of a visual tutorial.
 */
export function ProjectCheck({ samples }: { samples: readonly SampleProject[] }) {
  const { t } = useTranslation("pcb");
  const [over, setOver] = useState(false);
  const check = useMutation<CheckReport, Error, { file: Blob; name: string }>({
    mutationFn: ({ file, name }) => checkProject(file, name),
  });

  // The assistant sees the report while this page shows it.
  const report = check.data;
  usePublishScreen("drc", report ? describeCheck(report.project, report.erc, report.drc) : "");

  const send = (file: File | undefined) => {
    if (file) check.mutate({ file, name: file.name });
  };
  const sample = async (project: SampleProject) => {
    const zip = await (await fetch(project.zip)).blob();
    check.mutate({ file: zip, name: `${project.name}.zip` });
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    send(e.dataTransfer.files[0]);
  };

  const error =
    check.error instanceof ApiError
      ? dynamicT(t)(`check.errors.${check.error.reason}`, { defaultValue: t("check.errors.failed") })
      : check.error
        ? t("check.errors.failed")
        : null;

  return (
    <>
      <div
        className={styles.drop}
        data-over={over}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        <label className={styles.field}>
          <span>{t("check.pick")}</span>
          <input type="file" accept=".zip,application/zip" onChange={(e) => send(e.target.files?.[0])} disabled={check.isPending} />
        </label>
        <p className={`${styles.small} ${styles.muted}`}>{t("check.limits")}</p>
        <ButtonRow>
          {samples.map((p) => (
            <Button key={p.name} onClick={() => void sample(p)} disabled={check.isPending}>
              {p.label}
            </Button>
          ))}
        </ButtonRow>
      </div>

      <div aria-live="polite">
        {check.isPending ? <p role="status">{t("check.running")}</p> : null}
        {error ? (
          <p className={styles.notice} role="alert">
            {error}
          </p>
        ) : null}
      </div>

      {check.data ? (
        <section className={styles.report} aria-labelledby="check-result">
          <h3 id="check-result">
            {t("check.result", { project: check.data.project, kicad: check.data.kicad, seconds: (check.data.ms / 1000).toFixed(1) })}
          </h3>
          <ReportSummary results={[check.data.erc, check.data.drc]} />
          <div className={styles.grid}>
            <ReportView kind="erc" result={check.data.erc} />
            <ReportView kind="drc" result={check.data.drc} />
          </div>
        </section>
      ) : null}
    </>
  );
}
