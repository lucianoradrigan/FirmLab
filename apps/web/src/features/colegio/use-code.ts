import { useQuery } from "@tanstack/react-query";
import { loadLipoCode, loadProjectCode, loadSolutionCode } from "@/content/colegio/projects";
import { loadSources } from "@/platform/codegen-sources";
import { loadExample } from "@/platform/part-examples";

// Etapa 24: the code the Colegio pages show, read once per file (it is bundled: no network).
const forever = { staleTime: Number.POSITIVE_INFINITY, gcTime: Number.POSITIVE_INFINITY } as const;

/** A project's code, its challenge's solution, or a part's Uno example; null while it loads. */
export function useColegioCode(kind: "project" | "solution" | "example" | "lipo", id: string | undefined): string | null {
  const query = useQuery({
    queryKey: ["colegio-code", kind, id],
    queryFn: async () => (await (kind === "lipo" ? loadLipoCode() : kind === "project" ? loadProjectCode(id ?? "") : kind === "solution" ? loadSolutionCode(id ?? "") : loadExample(id ?? "", "arduino-avr"))) ?? "",
    enabled: id !== undefined,
    ...forever,
  });
  return query.data ?? null;
}

/** The code generator's sources («Crea el tuyo»). */
export function useCodegenSources() {
  return useQuery({ queryKey: ["codegen-sources"], queryFn: loadSources, ...forever }).data ?? null;
}
