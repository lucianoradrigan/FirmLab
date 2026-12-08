import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ServiceMissing } from "@/features/services/ServiceMissing";
import { Button } from "@/ui/Button";
import { healthQuery } from "./api";
import styles from "./pcb.module.css";

/** Shows its children only while the API answers; otherwise says how to get it (ServiceMissing). */
export function NeedsApi({ children }: { children: ReactNode }) {
  const { t } = useTranslation("pcb");
  const health = useQuery(healthQuery);
  if (health.isPending) return <p role="status">{t("api.checking")}</p>;
  if (health.isError || !health.data.ok) {
    return (
      <div className={styles.notice} role="status">
        <p>
          <strong>{t("api.offline")}</strong>
        </p>
        <ServiceMissing profile="standard" />
        <Button onClick={() => void health.refetch()}>
          {t("api.retry")}
        </Button>
      </div>
    );
  }
  return (
    <>
      <p className={`${styles.small} ${styles.muted}`}>{t("api.online", { kicad: health.data.kicad })}</p>
      {children}
    </>
  );
}
