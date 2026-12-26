import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { type LoaderFunctionArgs, redirect, useLoaderData } from "react-router";
import { BLOCKS } from "@/domain/power/blocks";
import { CircuitsHome } from "@/features/circuits/CircuitsHome";
import { dynamicT } from "@/features/circuits/i18n";
import { MinimalPage } from "@/features/circuits/MinimalPage";
import { PowerBlockPage, PowerHome } from "@/features/circuits/power/PowerPages";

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

function PowerTitle({ page, children }: { page: string; children: ReactNode }) {
  const { t } = useTranslation();
  const { t: tc } = useTranslation("circuits");
  return <Titled title={t("titles.circuitsPower", { page: dynamicT(tc)(page) })}>{children}</Titled>;
}

export function PowerComponent() {
  return (
    <PowerTitle page="power.title">
      <PowerHome />
    </PowerTitle>
  );
}

/** An address with no such block leads to the list. */
export function powerBlockLoader({ params }: LoaderFunctionArgs) {
  const block = BLOCKS.find((b) => b.id === params.block);
  return block ?? redirect("/circuits/power");
}
export function PowerBlockComponent() {
  const block = useLoaderData<(typeof BLOCKS)[number]>();
  return (
    <PowerTitle page={`power.${block.id}.title`}>
      <PowerBlockPage key={block.id} block={block} />
    </PowerTitle>
  );
}
