# Cómo agregar una placa

> **¿Solo quieres que la placa aparezca en la plataforma?** Usa un **kit de placa**: el asistente
> `#/boards/new` (tarjeta «Add a board» de la galería) o `POST /api/boards`, sin tocar código. El
> formato, los niveles (Catálogo, Simulada, Emulada) y los permisos están en
> [`docs/board-kit.md`](board-kit.md); el ejemplo, en `packs/boards/_template/`.
>
> Esta guía es para lo que el kit no cubre: una placa **en git** con labs propios, modelo 3D
> procedural, piezas señaladas en el explorador 3D o simuladores. Un kit sirve de punto de partida:
> descomprímelo en `packs/boards/<id>/` y complétalo con los campos de abajo.
>
> Qué archivos reunir antes (diseño, STEP, imagen, licencias) y cómo convertirlos: [`archivos-de-una-placa.md`](archivos-de-una-placa.md).

Una placa es un **pack de datos**: una carpeta en `packs/boards/<id>/` con un `board.json`. La web encuentra los packs sola (`apps/web/src/platform/board-registry.ts`), los valida contra el esquema al arrancar y los muestra en `#/boards`. Agregar una placa no exige tocar rutas ni componentes, salvo en los tres puntos que se indican abajo.

Ejemplos completos: `packs/boards/esp32-s3-devkitc1/board.json` (la placa de esp-labs) y `packs/boards/nucleo-g474re/board.json` (la NUCLEO-G474RE, agregada en la Etapa 3).

## 1. El pack de la placa

Crea `packs/boards/<id>/board.json`. El `id` debe coincidir con el nombre de la carpeta (minúsculas, números y guiones). Empieza el archivo con
`"$schema": "../../../packages/pack-schema/schema/board.schema.json"` y tu editor validará y autocompletará cada campo.

| Campo | Qué es | Cómo verificarlo |
|---|---|---|
| `name`, `vendor` | Nombre comercial completo y fabricante | Manual de usuario de la placa |
| `display.short` / `variant` / `family` | Textos cortos para la portada y el pinout: `"NUCLEO-G474RE"`, `"STM32G474RE · Cortex-M4F"`, `"STM32"` | — |
| `tracks` | Las pistas de laboratorios que se ven con esta placa, en orden | `TRACK_IDS` en `packages/pack-schema/src/constants.ts` |
| `mcu` | Carpeta de `packs/mcus/` del microcontrolador | Ver §2 |
| `headers` | Filas de pines por lado (`L`, `R`), de arriba abajo; varios headers por lado se dibujan seguidos, con un hueco entre ellos | **Tabla de conectores del manual oficial.** No transcribir de memoria: la de la Nucleo se verificó con UM2505 Rev 7, tabla 15 |
| `pinLabels` | Lo que se imprime junto al pin cuando difiere de su nombre (`"PA6": "D12 PA6"`) | Serigrafía de la placa |
| `pinClasses` | `power`, `gnd` y `avoid` (reset, strapping, depuración); el resto se pinta como seguro | Manual y datasheet |
| `parts` | Las piezas que el explorador 3D señala: `id` (debe existir en el modelo 3D), `icon` (de `apps/web/src/ui/parts/registry.ts`), `side` y `uses`, la regla que dice qué lecciones usan la pieza | `UsageRuleSchema` en `packages/pack-schema/src/usage.ts` |
| `model3d` | `{ "procedural": "<modelo>" }`, uno de `PROCEDURAL_MODELS` (los archivos GLB llegarán en otra etapa) | — |
| `datasheets` | Documentos oficiales, **solo enlazados**, con su condición de uso en `license` | Que la URL responda |
| `simulation` | `behavioral` y, si hay emulador, su motor y el estado verificado de cada periférico (`ok`, `partial`, `blocks`, `missing`) | Un spike como `docs/spikes/etapa-1-emulacion.md`. No declarar `ok` sin haberlo probado |
| `logicVolts` | Tensión lógica de sus pines de E/S en V (3.3 o 5). Los proyectos la usan para avisar de 5 V hacia 3,3 V (Etapa 13.6). Sin ella, esas comprobaciones quedan «por verificar» | Manual de la placa (tensión de E/S) |
| `toolchains`, `firmware` | Cómo se compila y qué pack de firmware usa | — |

Los pines que usa una lección (`PinUse` en `apps/web/src/domain/lesson.ts`) se nombran como en `headers`, con su lado (`side`), así que una lección escrita para una placa queda ligada a su pack.

## 2. El microcontrolador

Cada placa nombra su MCU por el id de un pack en `packs/mcus/<mcu>/mcu.json` (pines con sus funciones y advertencias, periféricos, emulador, documentos): lo que pide está en [`docs/board-kit.md` §9](board-kit.md#9-mcu-packs-developer-task). Agregar una familia nueva es tarea de desarrollo.

Crea `packs/mcus/<mcu>/`. Sin `chip.json`, la sección «Hoja de datos» muestra la **ficha MCU** (`McuSheet`, sacada de `mcu.json`), pensada para un microcontrolador nuevo que todavía no tiene hoja de datos. Con `chip.json` (esquema `packages/pack-schema/schema/chip.schema.json`), la placa tiene la hoja de datos completa, igual que el ESP32-S3, el ATmega328P, el STM32G474, el BCM2712 y el RP3A0 (Etapa 13.9):

- `about`: el nombre del chip, una frase de portada (`lead`) y `docs`, la letra de cada cita (`C`, `T`, `X`…) con el título y la URL oficial del documento. Las citas de esos chips abren el PDF del fabricante; el lector integrado y el libro son solo de la referencia del ESP32-S3 (`descent` y `book` en `false` para los demás).
- `pins` en el mismo orden que `mcu.json`; si los pines se llaman por puerto (PB5), cada uno lleva `name`. Las columnas de la tabla de pines son solo los tipos de función que el chip tiene.
- `memory`, `clocks` y `power` pueden ir vacíos (un SoC con Linux): la página «Por dentro» lo explica en vez de mostrar secciones vacías.
- Cada dato con su sección del documento. Lo que no tenga fuente se marca «por verificar» en el texto.
- La traducción va en `apps/web/src/locales/es/content/chip-<mcu>.json`; el inglés se genera con `pnpm i18n:extract`. `packs.test.ts` comprueba que los pines sigan a `mcu.json`, que los avisos citados existan y que cada letra de cita tenga su documento.

## 3. Lo que sí pide código (una vez por modelo o por pista)

1. **Modelo 3D procedural.** Si la placa usa un modelo nuevo, agrégalo a `PROCEDURAL_MODELS` (`packages/pack-schema/src/constants.ts`), escribe su escena en `apps/web/src/features/home/board3d/` (con `anchors` para cada pieza) y regístralo en `models.ts`. Agrega también su geometría y su decoración al pinout 2D (`apps/web/src/features/board/BoardPinout.tsx`). TypeScript marca lo que falta: los registros están tipados por modelo.
2. **Textos de las piezas.** `board.parts.<id>.title` y `.text` en `apps/web/src/locales/{en,es}/home.json`. Un test exige que cada pieza de cada pack tenga texto en inglés y en español.
3. **Pista de laboratorios.** Si la placa trae labs propios: el id de la pista en `TRACK_IDS`, su entrada en `apps/web/src/content/tracks.ts`, el archivo de lecciones en `content/lessons/<pista>.ts` (en inglés), su carga en `content/queries.ts` y en `content/catalogues.test.ts`. Después corre `pnpm i18n:extract` y escribe la traducción en `locales/es/content/lessons/<pista>.json`. También van su icono en `content/icons.ts` y su kit en `content/kit.ts`.

## 4. Simuladores de los labs (`SimAdapter`)

Cada simulador de un lab nuevo habla con `packages/sim-core`, nunca directamente con la vista:

- **Conductual (en el navegador):** la lógica del firmware reescrita en TS como `BehavioralFirmware` (funciones puras del tiempo de simulación), con tests contra los números del handbook. En la vista, `useBehavioralSim()` (`apps/web/src/platform/use-behavioral-sim.ts`) avanza el tiempo con el bucle de frames y la vista dibuja lo que reporta el adaptador (pines, serie). Ejemplos: `apps/web/src/labs/stm32/`.
- **Emulado (servidor, Etapa 6):** `createWebSocketAdapter()` cumple el mismo contrato hablando el protocolo de `packages/sim-core/src/protocol.ts` (JSON versionado, validado en ambos extremos). La vista no cambia: solo cambia el adaptador.

### Dónde corre la placa: `simulationSupport` (Etapa 13.8)

La pregunta «¿dónde corre esta placa?» tiene una sola respuesta:
`simulationSupport(board, MCUS)` en `apps/web/src/domain/simulation-support.ts`. La usan la
página de la placa, el paso «Firmware y emulación» del asistente de placa nueva y la sección
Simulación de un proyecto (`SimulationSupportNote`).

- **El chip decide el motor.** El `emulator.engine` del pack del MCU (`packs/mcus/<mcu>/mcu.json`)
  es el registro chip → motor. `ENGINES`, en el mismo archivo, dice dónde corre cada motor (en
  el navegador o en el runner) y su nombre en pantalla. Un test exige que todo motor que nombre
  un pack de MCU esté en `ENGINES`.
- **La placa dice qué se probó.** Su `simulation.emulator.peripherals` (o el `emulator` de un kit)
  lleva cada periférico con `ok`, `partial`, `blocks` o `missing`.
- **Tres respuestas:**
  - `board`: la placa nombra el motor y al menos un periférico está en `ok`;
  - `chip`: su chip corre en un motor, pero de esta placa no se probó nada todavía;
  - `none`: ningún motor corre ese chip. Hoy es el caso de las Raspberry Pi; la decisión está
    en `docs/emulacion.md`.
- **Un motor que no corresponde.** Si la placa nombra un motor que no es el de su chip, aparece
  `mismatch` y la nota lo avisa.

Una placa nueva con un chip que ya tiene motor (por ejemplo, otra placa con ATmega328P) muestra
`chip` desde el primer momento. Para que pase a `board`, prueba un lab en el emulador y marca lo
que funcionó.

Para sumar un motor nuevo:

1. Agrégalo al `emulator` del pack del MCU.
2. Regístralo en `ENGINES`.
3. Asígnalo a las piezas de proyecto que soporte (`simulation.engines` de
   `packs/components/<id>/module.json`). Un test de `packages/pack-schema` rechaza un motor que
   ninguna placa corre.

## 5. Comprobar

```sh
make check   # esquema y packs, sim-core, web (incluye: piezas con texto, pines únicos, cambio de placa)
make build
make web     # http://localhost:5180/#/boards → "Usar la …" y recorrer inicio, una lección y la ficha
```

Revisa la placa nueva en el navegador a 1280 y a 390 px, sin errores de consola.
