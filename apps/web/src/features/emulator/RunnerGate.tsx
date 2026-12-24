import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { runnerHealthQuery } from "@/domain/emulator/runner-api";
import { ServiceMissing } from "@/features/services/ServiceMissing";
import { Button } from "@/ui/Button";
import styles from "./emulator.module.css";

/**
 * Shows its children only while the runner answers and has its images; otherwise `without` (what the
 * guide can do on its own), or says how to fix it.
 */
export function RunnerGate({ children, without }: { readonly children: ReactNode; readonly without?: ReactNode }) {
  const { t } = useTranslation("emulator");
  const health = useQuery(runnerHealthQuery);
  if (health.isPending) return <p role="status">{t("runner.checking")}</p>;
  const missing = health.data ? Object.entries(health.data.images).filter(([, ok]) => !ok) : [];
  if (health.isError || !health.data.docker || missing.length > 0) {
    if (without) return without;
    return (
      <div className={styles.notice} role="status">
        {missing.length > 0 ? (
          <>
            <p>
              <strong>{t("runner.missing")}</strong>
            </p>
            <ul className={styles.mono}>
              {missing.map(([image]) => (
                <li key={image}>{image}</li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <p>
              <strong>{t("runner.offline")}</strong>
            </p>
            <ServiceMissing profile="standard" />
          </>
        )}
        <Button onClick={() => void health.refetch()}>{t("runner.retry")}</Button>
      </div>
    );
  }
  return children;
}
