// Sesión con la placa, H.3: corre el generador de FirmLab (worktree de solo lectura) sin tocar el repo.
// Solo el alias "@" de apps/web: el generador es puro (codegen/ no usa React ni la red).
import { defineConfig } from "vitest/config";
export default defineConfig({
  root: "/tmp/firmlab-main/apps/web",
  resolve: { alias: { "@": "/tmp/firmlab-main/apps/web/src" } },
  server: { fs: { allow: ["/tmp/firmlab-main", "/tmp/banco-gen"] } },
  cacheDir: "/tmp/banco-gen/.cache",
  test: { include: ["/tmp/banco-gen/gen.test.ts"], environment: "node" },
});
