import { useTranslation } from "react-i18next";
import { data, type LoaderFunctionArgs, useLoaderData } from "react-router";
import { PCB_COURSE, tutorialsOf } from "@/domain/pcb/tutorials";
import { CALCULATORS } from "@/features/pcb/calculators";
import { CalculatorPage, CalculatorsPage } from "@/features/pcb/CalculatorsPage";
import { CheckPage } from "@/features/pcb/CheckPage";
import { ExercisesPage } from "@/features/pcb/ExercisesPage";
import { FaultsPage } from "@/features/pcb/FaultsPage";
import { faultCasesQuery } from "@/features/pcb/fault-cases";
import { PartWizard } from "@/features/pcb/PartWizard";
import { PcbHome } from "@/features/pcb/PcbHome";
import { ReferencePage } from "@/features/pcb/ReferencePage";
import { TutorialPage } from "@/features/pcb/TutorialPage";
import { TutorialsPage } from "@/features/pcb/TutorialsPage";
import { dynamicT } from "@/features/pcb/i18n";
import { tutorialUnitQueries } from "@/features/pcb/tutorial-data";
import { courseIndexQuery, unitQuery } from "@/features/theory/data";
import { queryClient } from "../query-client";
import type { RouteErrorReason } from "../route-errors";

// Lazy route module: the PCB course in practice (#/pcb…). The tutorials are the PCB handbook's own
// units; the calculators and the reference project are bundled; checks and the part search use the API.

export async function homeLoader() {
  const index = await queryClient.ensureQueryData(courseIndexQuery(PCB_COURSE));
  // The library reads every tutorial's level and steps: load them together, before the page.
  await Promise.all(tutorialUnitQueries(index).map((q) => queryClient.ensureQueryData(q)));
  return null;
}

export async function tutorialLoader({ params }: LoaderFunctionArgs) {
  const unit = params.unitId ?? "";
  const index = await queryClient.ensureQueryData(courseIndexQuery(PCB_COURSE));
  if (!tutorialsOf(index).some((t) => t.unit.id === unit)) {
    throw data({ reason: "noTutorial", id: unit } satisfies RouteErrorReason, { status: 404 });
  }
  await queryClient.ensureQueryData(unitQuery(PCB_COURSE, unit));
  return { unit };
}

function Title({ page }: { page: string }) {
  const { t } = useTranslation();
  const { t: tp } = useTranslation("pcb");
  return <title>{t("titles.pcb", { page: dynamicT(tp)(page) })}</title>;
}

export function HomeComponent() {
  return (
    <>
      <Title page="home.title" />
      <PcbHome />
    </>
  );
}

export function ExercisesComponent() {
  return (
    <>
      <Title page="exercises.title" />
      <ExercisesPage />
    </>
  );
}

export async function faultsLoader() {
  await queryClient.ensureQueryData(faultCasesQuery);
  return null;
}

export function FaultsComponent() {
  return (
    <>
      <Title page="faults.title" />
      <FaultsPage />
    </>
  );
}

export function TutorialsComponent() {
  return (
    <>
      <Title page="library.title" />
      <TutorialsPage />
    </>
  );
}

export function TutorialComponent() {
  const { unit } = useLoaderData<typeof tutorialLoader>();
  return (
    <>
      <Title page="kind.tutorial" />
      <TutorialPage key={unit} unitId={unit} />
    </>
  );
}

export function CalculatorsComponent() {
  return (
    <>
      <Title page="calc.title" />
      <CalculatorsPage />
    </>
  );
}

export function calculatorLoader({ params }: LoaderFunctionArgs) {
  const id = params.calcId ?? "";
  if (!CALCULATORS.some((c) => c.id === id))
    throw data({ reason: "noCalculator", id } satisfies RouteErrorReason, { status: 404 });
  return { id };
}

export function CalculatorComponent() {
  const { id } = useLoaderData<typeof calculatorLoader>();
  const calc = CALCULATORS.find((c) => c.id === id);
  if (!calc) return null;
  return (
    <>
      <Title page={`calc.${calc.id}.title`} />
      <CalculatorPage calc={calc} />
    </>
  );
}

export function ReferenceComponent() {
  return (
    <>
      <Title page="reference.title" />
      <ReferencePage />
    </>
  );
}

export function CheckComponent() {
  return (
    <>
      <Title page="check.title" />
      <CheckPage />
    </>
  );
}

export function PartsComponent() {
  return (
    <>
      <Title page="parts.title" />
      <PartWizard />
    </>
  );
}
