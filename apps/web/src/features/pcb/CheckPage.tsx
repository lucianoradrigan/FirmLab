import { useMutation } from "@tanstack/react-query";
import { type DragEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { describeCheck } from "@/domain/assistant/screen";
import { usePublishScreen } from "@/features/assistant/screen-context";
import { Button, ButtonRow } from "@/ui/Button";
import { ApiError, type CheckReport, checkProject } from "./api";
import { NeedsApi } from "./ApiNotice";
import { REFERENCE_PROJECTS, type ReferenceProject, referenceViews } from "./reference";
import { ReportSummary, ReportView } from "./ReportView";
import { dynamicT } from "./i18n";
import styles from "./pcb.module.css";

/**
 * #/pcb/check: upload a zipped KiCad project; the API runs KiCad 10's own ERC and DRC (with the
 * schematic-parity check) and the report comes back explained. Nothing is stored on the server.
 */
export function CheckPage() {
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
  const sample = async (project: ReferenceProject) => {
    const zip = await (await fetch(referenceViews(project).zip)).blob();
    check.mutate({ file: zip, name: `${project}.zip` });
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
    <section className={styles.page} aria-labelledby="check-title">
      <header className={styles.header}>
        <p className={styles.kicker}>
          <Link to="/pcb">{t("home.kicker")}</Link>
        </p>
        <h2 id="check-title">{t("check.title")}</h2>
        <p>{t("check.intro")}</p>
      </header>

      <NeedsApi>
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
            {REFERENCE_PROJECTS.map((p) => (
              <Button key={p} onClick={() => void sample(p)} disabled={check.isPending}>
                {t(`check.sample.${p}`)}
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
      </NeedsApi>
    </section>
  );
}
