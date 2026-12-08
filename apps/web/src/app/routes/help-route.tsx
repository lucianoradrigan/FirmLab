import { data, type LoaderFunctionArgs, useLoaderData } from "react-router";
import { HELP_IDS } from "@/features/help/help-pages";
import { HelpArticle, HelpIndex } from "@/features/help/HelpView";
import type { RouteErrorReason } from "../route-errors";

// Lazy route module: the platform help (docs/help), #/help and #/help/:helpId.

export function helpLoader({ params }: LoaderFunctionArgs) {
  const id = params.helpId ?? "";
  if (!HELP_IDS.includes(id)) throw data({ reason: "noHelp", id } satisfies RouteErrorReason, { status: 404 });
  return { id };
}

export function IndexComponent() {
  return <HelpIndex />;
}

export function PageComponent() {
  const { id } = useLoaderData<typeof helpLoader>();
  return <HelpArticle key={id} id={id} />;
}
