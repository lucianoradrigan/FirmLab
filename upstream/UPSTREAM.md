# Código upstream

Copias fijadas (no submódulos) de los repositorios base, según PLAN.md §2.1. **No se editan aquí**: los cambios viven en `apps/` y `packs/`, y esta carpeta sirve para comparar y para traer versiones nuevas.

| Carpeta | Origen | Commit | Licencia |
|---|---|---|---|
| `esp-labs/` | https://github.com/agharsallah/esp-labs | `72f1fc1f5cb81a5fadb4ccc97b29bf5fc68fa30b` | MIT © 2026 Abderrehmen Gharsallah |
| ~~`esp-labs-web/`~~ (quitada en la 0.21.0: sin uso) | https://github.com/agharsallah/esp-labs-web | `8661f1b2d493423913e2571a4cc76fa282cf8c65` | MIT © 2026 Abderrehmen Gharsallah |

Los commits se leyeron del comentario de los ZIP de GitHub (`unzip -z`); las huellas de los ZIP están en `THIRD_PARTY_NOTICES.md`.

La copia de `esp-labs-web/` se quitó en la versión 0.21.0: desde la Etapa 2 nada la leía (ni el build, ni las pruebas, ni la imagen), y `apps/web/` es su copia de trabajo. Para comparar con upstream: `git clone https://github.com/agharsallah/esp-labs-web && git -C esp-labs-web checkout 8661f1b2d493423913e2571a4cc76fa282cf8c65`. La licencia MIT completa está en `THIRD_PARTY_NOTICES.md` §4.

## Qué se dejó fuera de la copia
- `esp-labs-web/docs-llm/` — referencia de Espressif (copyright de Espressif) y documentación de terceros.
- `esp-labs-web/docs/media/` — GIF de demostración del sitio original (23 MB). Los enlaces del README de upstream a esas imágenes quedan rotos aquí.

## Uso en la plataforma
- `upstream/esp-labs/` **se usa tal cual** como firmware pack: la web lo lee en el build (`FIRMWARE_DIR=../../upstream/esp-labs`) y el build worker lo compila.
- `apps/web/` es la copia de trabajo de `esp-labs-web`. Cambios respecto de upstream (Etapa 1):
  - Workspace pnpm en la raíz del repo (lockfile movido, importador `apps/web`); paquete renombrado a `web`.
  - Sin Vercel: fuera `@vercel/analytics`, `@vercel/speed-insights`, `VercelInsights.tsx`, `lib/insights-url.ts` (+ test), `vercel.json`, `.vercelignore`, los scripts `deploy:*` y los workflows de `.github/`.
  - Fuentes autoalojadas (`@fontsource-variable/archivo` con eje de anchura, `@fontsource/ibm-plex-mono` 400–600) en lugar de Google Fonts; precacheadas por el service worker.
  - Idioma inicial configurable con `VITE_DEFAULT_LOCALE` (por defecto `en` desde la Etapa 9; antes `es`. Los tests usan `auto` como upstream).
  - La lista de contribuidores ya no llama a la API de GitHub en el build salvo con `CONTRIBUTORS_FETCH=1`.
  - `FIRMWARE_DIR` por defecto `../../upstream/esp-labs`; `FIRMWARE_REQUIRED=1` lo vuelve obligatorio (imagen Docker).
  - Servidor de desarrollo y preview escuchan en todas las interfaces (necesario dentro de Docker; Compose publica solo en `127.0.0.1`).
  - Crédito visible en "Acerca de": *Embedded IA está construida sobre ESP32 Labs…* (además del "Hecho por" original).
  - `index.html` en español con título *Embedded IA*.
- Cambios de la Etapa 2 (board packs):
  - Los datos de la placa y del chip salen del código y pasan a `packs/boards/esp32-s3-devkitc1/board.json` y `packs/mcus/esp32s3/chip.json`, validados con `@embedded-ia/pack-schema` (zod/mini). Se borraron `src/content/chip/{blocks,clocks,facts,gotchas,memory,pins,power}.ts`.
  - `src/domain/board.ts`: funciones puras que reciben la placa (`boardHeader`, `classifyPin`, `pinLabel`, `pinIndex`) en lugar de las constantes `HEADER`/`ALIAS`/`AVOID`.
  - `src/domain/chip.ts`: `BLOCK_FAMILIES` y `PIN_FUNCTION_KINDS` vienen de `pack-schema`; `UsageRule` suma `boot`, `anyPinExcept` y `firmware: "main"`.
  - `src/features/home/board3d/parts.ts`: `boardParts(board)` lee las piezas del pack (antes `BOARD_PARTS` y funciones `USES` en código).
  - `src/platform/`: `board-registry.ts`, `chip-registry.ts` (cargan `packs/` por glob) y `use-board.ts` (contexto `BoardContext`, por defecto la placa por defecto).
  - `src/features/reference/docs-map.ts`: los enlaces oficiales salen de `datasheets[].refDocs` del pack.
  - Ruta nueva `#/boards/:boardId` (`#/boards` redirige a la placa por defecto) con `features/board/BoardPage.tsx`; textos en `en` y `es` (`boardPage.*`, `titles.board`, `routeError.reasons.noBoard`).

- Cambios de la Etapa 3 (segunda placa y SimAdapter):
  - Placa elegida por navegador (`platform/board-store.ts`) repartida con `BoardContext` desde `AppLayout`; menú con "Placas" (`#/boards`); "Hoja de datos" solo si el micro tiene `chip.json`.
  - Pistas por placa (`tracksFor`), pista nueva `stm32` (ST-21, ST-26) con widgets `st-pwm` y `st-uart` (`labs/stm32/`, namespace `labs-stm32`) sobre `@embedded-ia/sim-core`.
  - Modelo 3D `nucleo-64` y registro `board3d/models.ts`; `BoardPinout` con geometría y decoración por modelo; `parts.ts` valida las piezas contra el modelo.
  - Textos con la placa como variable en los 12 idiomas (`hero.kicker`, `hero.title`, `board.pinout.title`); textos nuevos en `en` y `es`.
  - El kit solo lista piezas que usa alguna lección de la placa; la leyenda y la rutina "Entre lecciones" de esp-labs solo con la DevKitC.

- Cambios de la Etapa 4 (teoría):
  - `features/theory/` y rutas `#/theory…` (namespace de página `theory`, KaTeX); entrada "Teoría" en el menú; tarjeta de teoría en `LessonPage` y lista en `BoardPage`.
  - Pista `idf` (`content/lessons/idf.ts`, ESP-21…26) con campo `code` en la lección (`codeEnvOf`); `tools/firmware/handbook.ts` suma los labs del handbook al lector de código; `tools/theory/vite-plugin.ts` sirve y emite las figuras.
  - Estado `untested` en `domain/progress.ts` (anillo y leyenda); `TrackBoard` envuelve las rutas de lección y de código.
  - Tablas anchas de la teoría con `ui/ScrollBox`.

- Cambios de la Etapa 5 (KiCad):
  - `features/pcb/` y `domain/pcb/`, rutas `#/pcb…` (namespace de página `pcb`, en `en` y `es`); entrada "PCB" en el menú; motivo de error `noTutorial`.
  - `config/env.ts` suma `VITE_API_BASE` (por defecto `/api`); `vite.config.ts` reenvía `/api` al API en desarrollo y cachea al verlos los SVG, GLB y ZIP del proyecto de referencia (`pcb-reference`).

## Traer una versión nueva de upstream
1. Descargar el ZIP de `main` (o clonar) y anotar el commit.
2. Reemplazar la carpeta correspondiente en `upstream/` con las mismas exclusiones.
3. `git diff` de `upstream/` → aplicar en `apps/web` lo que corresponda.
4. Actualizar la tabla de arriba.
