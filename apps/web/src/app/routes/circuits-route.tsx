import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CircuitsHome } from "@/features/circuits/CircuitsHome";
import { MinimalPage } from "@/features/circuits/MinimalPage";

// Lazy route module: the circuits around a bare chip (#/circuits…, Línea P).

function Titled({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <title>{title}</title>
      {children}
    </>
  );
}

export function HomeComponent() {
  const { t } = useTranslation();
  return (
    <Titled title={t("titles.circuits")}>
      <CircuitsHome />
    </Titled>
  );
}

export function MinimalComponent() {
  const { t } = useTranslation();
  return (
    <Titled title={t("titles.circuitsMinimal")}>
      <MinimalPage />
    </Titled>
  );
}
