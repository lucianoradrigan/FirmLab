import type { Environment } from "./channel.ts";

/**
 * Línea T, T4.1: places by how fast the signal falls. The exponents and deviations are the usual
 * teaching values, typical and not measured: the page says so and lets them be changed.
 */
export const ENVIRONMENTS = [
  { id: "free", n: 2, sigmaDb: 0, extraLossDb: 0 },
  { id: "outdoor", n: 2.7, sigmaDb: 4, extraLossDb: 0 },
  { id: "indoor", n: 3, sigmaDb: 5, extraLossDb: 0 },
  { id: "walls", n: 3.5, sigmaDb: 6, extraLossDb: 10 },
] as const satisfies readonly Environment[];
export type EnvironmentId = (typeof ENVIRONMENTS)[number]["id"];
export const environment = (id: string | undefined): Environment => ENVIRONMENTS.find((e) => e.id === id) ?? ENVIRONMENTS[0];
