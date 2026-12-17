# PLAN — Plataforma web open source para Diseño de PCB y Programación de Microcontroladores

> **Estado:** decisiones aprobadas (2026-12-02). **Etapas 0 y 1 completadas** (ramas `etapa-0-insumos` y `etapa-1-base`, ver §5). Siguiente: Etapa 2.
> Cambios de la revisión aprobada: §4 (decisiones aprobadas), §2.1, §2.3 (emulación real investigada), §2.4 (guía de componentes), Etapas 1, 3, 5 y 6.

---

## 0. Resumen ejecutivo

1. Los dos repos base no son "dos simuladores": son dos mitades de un mismo proyecto MIT (A. Gharsallah).
   - `esp-labs` = **firmware real** (32 labs PlatformIO/Arduino para ESP32‑S3 + kit de librerías + apps compañeras + tests de host en C++).
   - `esp-labs-web` = **la guía web** (React 19 + Vite 8 + three.js) con **simuladores conductuales**: la lógica de cada firmware se reescribe a mano en TypeScript puro. No ejecuta binarios ni emula Xtensa.
2. El video de referencia es una grabación de 43 s de `esp-labs-web` en producción: es la UX objetivo, y ya la tenemos en código.
3. El handbook de firmware (v9) cubre tres plataformas: Raspberry Pi 5 (Linux), ESP32‑S3 (**ESP‑IDF**, no Arduino) y STM32G474RE (HAL/CubeIDE). El handbook de PCB (v12) está centrado en **KiCad 10**, con 16 tutoriales y un proyecto guiado de nodo sensor ESP32‑S3. Ninguno de los dos trae proyectos KiCad nativos.
4. **Decisión central (aprobada):** copiar `esp-labs-web` como frontend, extraer lo específico de ESP32 a *board packs* declarativos y añadir un backend FastAPI. Todo autocontenido en **un solo repo y un `docker compose`**, sin depender de servicios externos.
5. **Emulación real (aprobada):** ESP32 con **QEMU de Espressif**; STM32 con **Renode** (ver §2.3: es la opción con más placas y más fácil de extender). Ambos emuladores tienen huecos de periféricos que hay que cubrir; se verifica con un *spike* en la Etapa 1 antes de comprometer el diseño.
6. El intento anterior en git se descarta. Solo se aprovechan el índice de los handbooks y la configuración Ollama/llama.cpp tipo OpenAI.

---

## 1. Radiografía técnica de los insumos

### 1.1 `esp-labs` (firmware)

| Aspecto | Hallazgo |
|---|---|
| Licencia | MIT © 2026 Abderrehmen Gharsallah |
| Stack | PlatformIO 6.2.0 (vía `uv`), plataforma pioarduino 55.03.312‑1 (Arduino‑ESP32 3.x), placa `esp32-s3-devkitc1-n16r8` (16 MB flash, 8 MB PSRAM). Consola serie por UART0 (no USB‑CDC), lo que permite verla en QEMU |
| Estructura | `labs/<lab>/platformio.ini` (`extra_configs = ../../common.ini`), `kit/lib/*`, `kit/include/pins.h`, `labs.json` (índice máquina) |
| Labs | 32: Intro (01, 02), Display (03, 03b, pin‑check), Wi‑Fi W1–W3, RFID R1–R9, BLE B1–B8, Sound S1–S8 |
| Periféricos usados | LEDC (PWM), RMT (`rgbLedWrite`), SPI (ST7789, RC522), I²S/ADC (sonido), Wi‑Fi, BLE |
| Apps | `apps/dashboard`, `door-app`, `friends-app`, `ble-app`, `ai-gateway` |
| Tests | `tools/host-tests.sh`: tests C++17 de lógica pura |

### 1.2 `esp-labs-web` (guía web + simuladores)

| Aspecto | Hallazgo |
|---|---|
| Licencia | MIT © 2026 Abderrehmen Gharsallah (piden crédito visible "Based on ESP32 Labs…") |
| Stack | React 19.3 + React Compiler, React Router 8 (hash), TanStack Query 5, zod 4, i18next (12 idiomas, incluye `es`), three.js 0.186, CSS Modules, Vite 8, Vitest 5, ESLint estricto, PWA. Node ≥ 24.14, pnpm 11. ~695 archivos, ~70 k líneas |
| Arquitectura | `app → features → content/widgets → labs → ui → lib`, `domain/` puro y testeado. Widgets lazy por id en `widgets/registry.ts` |
| Motor de simulación | Conductual (`labs/<track>/*-firmware.ts`), `Simulation` + `useFrameLoop`, lab‑screen engine, Terminal serie simulado |
| 3D | Placa procedural (`esp32-scene.ts`), 42 SVG isométricos de piezas |
| Lector de código | `tools/firmware/vite-plugin.ts` lee `FIRMWARE_DIR` en build; analizador C++ propio |
| Datasheet | Datos curados citados (`content/chip/*`) + Technical Reference de Espressif (copyright Espressif) |
| Acoplamiento a ESP32 | Localizado: `domain/board.ts`, `content/chip/*`, `esp32-scene.ts`, `features/chip/*` (~51 módulos) |

### 1.3 Qué reutilizar y qué no

| Pieza | Decisión |
|---|---|
| `esp-labs-web` completo | Copiar (base del frontend) |
| `domain/board.ts`, `content/chip/*`, `esp32-scene.ts` | Refactorizar a board pack |
| Simuladores conductuales | Conservar como modo `behavioral` (y respaldo cuando el emulador no cubre un periférico) |
| Analizador C++ | Generalizar a C (ESP‑IDF, HAL) |
| Lector de reference | Generalizar a N datasheets por placa/componente |
| `esp-labs` labs + kit | Reutilizar tal cual como firmware pack |
| Apps compañeras | Fuera del núcleo |
| Vercel | Descartar |
| `docs-llm/esp32-s3` (Espressif) | Excluido de la distribución hasta confirmar licencia |
| Intento anterior | Descartar |

### 1.4 Handbooks

- **Firmware v9:** Partes I–VI (arquitecturas, periféricos genéricos, RPi 5, ESP32‑S3 con ESP‑IDF, STM32G474RE con HAL, integración IIoT); capítulos de asignación de pines por plataforma; labs `lab_projects/01–08,10` y `09_expanded/` (ESP‑21…26, ST‑21…26, RPI‑21…28); `firmware_calculations.py`.
- **PCB v12:** 17 capítulos + apéndices (checklist, fórmulas, flujo KiCad 10, protocolo de captura); 16 tutoriales KiCad; calculadoras Python; `esp32_worked/` (pin map, BOM). Imágenes térmicas sin licencia de redistribución → excluidas.

### 1.5 Video de referencia

Grabación de `esp-labs-web.vercel.app`: home con placa 3D y callouts, "What's on your bench?", lecciones con monitor serie interactivo, Wi‑Fi, audio, RFID. Tema oscuro, verde PCB y cobre. La UX objetivo ya existe en el código.

### 1.6 Reproducción (2026-12-02)

`host-tests.sh` 14/14 ✅ · `pio run` 02-led y 03-display ✅ · `pnpm install/lint/tsc/test/build` ✅ (694/694; 6 tests de UI sensibles a carga de CPU) · `dist/` servido en Chrome igual que el video ✅. No probado: flasheo, apps compañeras.

---

## 2. Arquitectura objetivo

### 2.1 Principios

1. **No romper el núcleo de la copia:** extracciones e inversiones de dependencia con la suite de tests verde en cada etapa.
2. **Todo lo que es dato es dato:** placas, MCUs, componentes, lecciones, capítulos y guías KiCad son packs validados con zod/JSON Schema.
3. **Autocontenido (aprobado):**
   - Un solo repositorio. El código upstream se **copia** (no submódulos) en `upstream/` con su commit de origen anotado en `upstream/UPSTREAM.md`.
   - Un solo `docker compose`; todas las imágenes se construyen desde `infra/docker/` con versiones fijadas.
   - Toolchains (PlatformIO, ESP‑IDF, arm‑gcc), QEMU, Renode, librerías KiCad y modelos LLM se descargan una vez (`make bootstrap`) a volúmenes locales; después todo funciona sin Internet.
   - Ninguna función depende de un servicio externo; los externos (SnapEDA, distribuidores) son enlaces o complementos opcionales.
4. **Frontend estático primero:** lo que funciona offline hoy sigue funcionando sin backend.
5. **Añadir una placa = añadir un pack**, sin tocar código del núcleo.

### 2.2 Estructura de carpetas

```
embedded-ia/
├── PLAN.md  README.md  LICENSE (MIT)  THIRD_PARTY_NOTICES.md  Makefile
├── source/                      # insumos originales (ZIP, video) — gitignored
├── upstream/                    # copias fijadas de esp-labs y esp-labs-web + UPSTREAM.md
├── apps/
│   ├── web/                     # copia de esp-labs-web (+ src/platform/: board-registry, sim-adapters, pack loader)
│   └── api/                     # FastAPI: build/ emulate/ kicad/ parts/ assets/ assistant/
├── packages/
│   ├── pack-schema/             # tipos + JSON Schema de packs
│   ├── sim-core/                # contrato SimAdapter, bus de pines/serie
│   └── content-tools/           # LaTeX → MDX/JSON, indexador RAG
├── packs/
│   ├── boards/                  # esp32-s3-devkitc1/, nucleo-g474re/, … (uno por placa)
│   ├── emulators/               # qemu-esp32s3/, renode-stm32g474/ (.repl, scripts, modelos de periféricos)
│   ├── firmware/                # esp-labs/ (Arduino), handbook-fw/ (ESP-IDF / HAL)
│   ├── components/              # LED, RC522, BMI270… con datasheet + 3D
│   └── courses/                 # firmware-v9/, pcb-v12/ (+ proyectos .kicad_* de referencia)
├── infra/
│   ├── compose.yaml             # perfiles: web, api, build-worker, emulator, kicad-worker, ollama
│   └── docker/
└── tests/e2e/                   # Playwright
```

### 2.3 (a) Simulador multi‑MCU + emulación real + datasheets + modelos 3D

**Board pack** (`packs/boards/<id>/board.json`):

```jsonc
{
  "id": "esp32-s3-devkitc1",
  "mcu": "esp32s3",
  "headers": [{ "id": "J1", "side": "L", "pins": ["3V3","3V3","RST","4", ...] }],
  "pinFunctions": { "4": ["GPIO4","ADC1_CH3","TOUCH4"], ... },
  "model3d": { "src": "model.glb" } | { "procedural": "esp32-devkitc" },
  "datasheets": [{ "title": "...", "url": "...", "license": "..." }],
  "simulation": {
    "behavioral": true,
    "emulator": { "engine": "qemu-esp32s3", "peripherals": ["uart","timers","twai","gpio*","ledc*"] }
  },
  "toolchains": ["pio-arduino", "esp-idf"]
}
```

Cada lab declara qué periféricos necesita; la plataforma elige **emulado** si el emulador los cubre todos y **conductual** si no, y la UI lo indica con una etiqueta ("Emulado" / "Simulado").

**`SimAdapter`** (`packages/sim-core`): `load · reset · step · onSerial · writeSerial · pins() · setInput(pin, v)`. Implementaciones:

| Adaptador | Dónde corre | Placas | Licencia |
|---|---|---|---|
| `behavioral` | navegador | todas (los `*-firmware.ts`) | MIT |
| `qemu-espressif` | servidor (contenedor) | ESP32, ESP32‑S3, ESP32‑C3 | GPL‑2.0, proceso separado |
| `renode` | servidor (contenedor) | STM32 (F0/F1/F4/F7/G0/H7/L0/L1/L5/WBA), nRF52, RISC‑V… | MIT |
| `avr8js` | navegador | Arduino Uno/Nano/Mega | MIT |
| `rp2040js` | navegador | Raspberry Pi Pico | MIT |

El servidor expone cada emulación por **WebSocket** (UART + eventos de pines + entradas), con el mismo contrato que el adaptador conductual.

**ESP32‑S3 con QEMU de Espressif — qué cubre de verdad** (tabla oficial de `esp-toolchain-docs/qemu`):

- ✅ Doble núcleo, UART, matriz de interrupciones, flash/PSRAM, eFuse, RNG, GDMA, cripto, SysTimer, Timer Groups, TWAI/CAN, Ethernet OpenCores (virtual), framebuffer RGB (virtual).
- ❌ GPIO matrix/IOMUX, LEDC, RMT, SPI de propósito general, I²C, I²S, Wi‑Fi, Bluetooth, USB, ADC. (En el ESP32 clásico sí hay LEDC.)
- **Consecuencia:** los labs de lógica, FreeRTOS, UART, timers, NVS y CAN corren tal cual. Los de LED, pantalla, RFID, sonido, Wi‑Fi y BLE no corren sin trabajo adicional.
- **Plan:** imagen propia `qemu-esp32s3-edu` (fork GPL en contenedor, publicado con su fuente) que añade modelos mínimos de GPIO, LEDC y RMT y emite los cambios de pin por un socket hacia el `SimAdapter`. SPI/I²C con dispositivos virtuales (ST7789 → framebuffer, RC522, BMI270) en una segunda fase. Wi‑Fi y BLE quedan en modo conductual; la red se puede ofrecer con la Ethernet virtual.

**STM32 con Renode — por qué y cómo:**

- QEMU upstream solo trae unas pocas placas STM32 (netduino2/plus2, olimex‑h405, stm32vldiscovery, B‑L475E‑IOT01A); Renode trae muchas más familias, es MIT, permite observar GPIO, simular varios nodos (útil para CAN) y tiene integración con Robot Framework (útil para autocorrección de labs).
- Renode **no trae el STM32G474** (sí G0, F4, L5, H7…). Hay que escribir `packs/emulators/renode-stm32g474/stm32g474.repl` componiendo modelos ya existentes en Renode (`STM32_GPIOPort`, `STM32F7_USART`, `STM32_Timer`, `STM32F4_EXTI`, `STM32SPI`, `STM32G0_ADC`, `STM32G0DMA`, `STMCAN`) y crear modelos nuevos solo si hacen falta (FDCAN, DAC, CORDIC/FMAC).
- **Alternativa** si el G474 resulta muy costoso: usar en el curso una Nucleo que Renode ya soporte (p. ej. F4) para la emulación, manteniendo el G474 para hardware real.

**Datasheets:** lector de reference generalizado a N documentos; si la licencia no permite redistribuir, enlace oficial + datos curados con cita.
**Modelos 3D:** glTF/GLB en tiempo de ejecución; STEP → GLB en el backend (`kicad-cli pcb export glb` u `occt-import-js`); modelo procedural como respaldo.

### 2.4 (b) Módulo KiCad + búsqueda guiada de componentes

- Lecciones PCB a partir de los 16 tutoriales; **KiCanvas** (MIT) para ver `.kicad_sch/.kicad_pcb`; visor 3D (`kicad-cli pcb export glb` → Stage3d); calculadoras portadas a TS con los mismos casos de test; checklists marcables.
- **Validación de entregas:** ZIP del proyecto → `api/kicad` (contenedor KiCad 10) → `kicad-cli sch erc`, `pcb drc`, exports → informe en la UI.
- **Búsqueda de componentes** (`PartProvider.search(q)`):
  1. Librerías oficiales de KiCad indexadas localmente (siempre disponible, offline).
  2. SnapEDA: enlace directo a la ficha (sin scraping); API oficial si algún día hay clave.
  3. Opcionales: Octopart/Nexar, DigiKey/Mouser, `easyeda2kicad` (AGPL, CLI aparte).
- **Asistente "de la pieza a KiCad"** (aprobado como prioridad pedagógica), paso a paso:
  1. Buscar por nombre o MPN → ver resultados con su origen y licencia.
  2. Abrir el datasheet y localizar pinout, encapsulado y dimensiones recomendadas.
  3. Elegir símbolo y footprint (de la librería oficial o descargados).
  4. Auditar símbolo y footprint contra el datasheet con la checklist del cap. 3 del handbook (numeración de pines, pad 1, paso, courtyard, pasta).
  5. Añadir al proyecto: la plataforma genera las entradas de `sym-lib-table`/`fp-lib-table` con `${KIPRJMOD}` y la estructura de carpetas recomendada.
  6. Asociar el modelo 3D y verlo en el visor.

### 2.5 (c) Contenido teórico

LaTeX como fuente de verdad → pandoc + filtros Lua → MDX/JSON por sección (KaTeX), PDF con `latexmk`. `map.json` enlaza capítulos con labs, tutoriales, placas y componentes. Sección `#/theory` con el lector "book".

### 2.6 (d) Asistente con LLM local

`/assistant/chat` (SSE) → Ollama o llama.cpp (API compatible OpenAI), apagado por defecto. RAG con embeddings locales en SQLite + sqlite‑vec, citas obligatorias, contexto de pantalla (lección, pin, log serie, informe DRC). Modo tutor.

---

## 3. Plan por etapas

Cada etapa termina con `pnpm check` + `pnpm build` verdes, tests nuevos, prueba en Chrome (escritorio y 390 px) sin errores de consola, y un PR revisable en rama propia.

### Etapa 0 — Insumos y licencias (½ día) ✅
- Mover ZIP y video a `source/`; `LICENSE` MIT; `THIRD_PARTY_NOTICES.md` (Gharsallah MIT, Espressif reference excluida, imágenes térmicas excluidas, librerías KiCad CC‑BY‑SA con excepción, QEMU GPL, Renode MIT).
- **Verificación:** `git status` sin binarios; inventario de licencias revisado.

### Etapa 1 — Base unificada + spike de emulación (2–3 días) ✅
- Monorepo pnpm/uv; `upstream/` con copias fijadas; `apps/web` = copia; compose con perfiles `web` y `build-worker`; quitar Vercel; crédito visible; idioma `es` por defecto; `make bootstrap`.
- **Fuentes autoalojadas** (Archivo, IBM Plex Mono, OFL) en lugar de Google Fonts, para cumplir §2.1.3 (hallazgo de la Etapa 0).
- **Spike QEMU:** compilar `01-hello` y `02-led` y correrlos en `qemu-system-xtensa -machine esp32s3`; registrar qué funciona y dónde se cuelga (LEDC/RMT).
- **Spike Renode:** blinky + UART HAL para G474 con un `.repl` mínimo; ver el log en el analizador de UART y el cambio de GPIO.
- **Verificación:** `docker compose up web` reproduce el video; tests de la web, 14 host tests y `pio run` verdes; informe del spike con decisión sobre G474 vs placa alternativa.

### Etapa 2 — Board pack ESP32‑S3 sin cambio visible (2–4 días)
`pack-schema`; extraer `domain/board.ts`, `content/chip/*`, `parts.ts`; `board-registry`; rutas `#/boards/:id` (strangler). **Verificación:** snapshots iguales; e2e del flujo del video.

### Etapa 3 — SimAdapter + segunda placa (3–5 días)
`sim-core`; adaptadores `behavioral` y contrato WebSocket; board pack NUCLEO‑G474RE (pines del handbook), GLB o procedural, datasheets; labs ST‑21 y ST‑26 conductuales. Plantilla documentada "cómo añadir una placa". **Verificación:** cambiar de placa cambia pinout, 3D, datasheets y labs.

### Etapa 4 — Teoría (3–5 días)
`content-tools`; `map.json`; `#/theory`; labs ESP‑21…26 con lector de código C. **Verificación:** 100 % de secciones convertidas; enlaces teoría ↔ práctica.

### Etapa 5 — KiCad y componentes (5–8 días) ✅
- 5a lecciones, calculadoras, checklists.
- 5b KiCanvas + proyecto KiCad simple de referencia generado por Claude (shield de 2 capas para la DevKitC: LED + resistencia, pulsador con pull‑up, conector I²C y header; con una variante que contiene un error DRC conocido para los tests). El usuario aportará después un proyecto más complejo.
- 5c `api/kicad` ERC/DRC.
- 5d `api/parts` + asistente "de la pieza a KiCad" + STEP→GLB.
- **Verificación:** el DRC detecta el error conocido; buscar "BMI270" lleva por los 6 pasos hasta tenerlo en el proyecto; el GLB se ve en Stage3d.

### Etapa 6 — Compilación y emulación real (requerida, 8–15 días) ✅ (6a parcial, 6c pendiente)
- `api/build`: compilación del código del alumno (PIO, ESP‑IDF, arm‑gcc) en contenedores efímeros con cuotas.
- `api/emulate`: QEMU‑Espressif y Renode tras el `SimAdapter` por WebSocket.
  - 6a: labs que el emulador ya cubre (UART, timers, FreeRTOS, NVS, CAN) en ESP32‑S3 y G474.
  - 6b: `qemu-esp32s3-edu` con GPIO/LEDC/RMT → `02-led` emulado con el LED de la UI reaccionando.
  - 6c: dispositivos SPI/I²C virtuales (ST7789, RC522, BMI270) en QEMU y Renode.
- **Verificación:** `02-led` compilado por el backend corre en QEMU, su log aparece en el monitor serie y el LED de la UI sigue el PWM; un lab HAL de UART corre en Renode.

### Etapa 7 — Asistente LLM local (3–5 días) ✅
`api/assistant`, RAG, panel en UI, perfil `ollama`. **Verificación:** 30 preguntas del curso con cita, sin Internet.

### Etapa 8 — Despliegue universitario ✅
Proxy, TLS, login institucional opcional, backups, guía para docentes (añadir placa / lección / capítulo).

### Etapa 9 — Plataforma multiplaca, nueva marca y alta de placas ✅
Inglés por defecto, nombre «Embedded IA», galería de placas con vista 3D por placa, packs de MCU, kit de placa (formato, validación, API y asistente `#/boards/new`).

### Etapa 10 — Experiencia: una placa activa, tutor, libro, Raspberry Pi y tutoriales ✅
Una sola placa activa en toda la app, portada que presenta la plataforma, Dr. Siete (tutor sin código), la teoría como libro (PDF.js), la Raspberry Pi en la plataforma, calculadoras con ruta propia, biblioteca de tutoriales de KiCad con stepper y videos, y la evaluación ampliada del asistente.

### Etapa 11 — Arduino Uno, tutor más rápido y útil, paridad de ST y portabilidad ✅ (GPU pendiente de instalación)
Arduino Uno R3 como kit de placa en git con 5 labs emulados en el navegador (avr8js); paridad de STM32 en Renode (EXTI, PWM en los pines, ADC, I²C); el tutor medido y acelerado, con el contexto de la placa como preferencia (no filtro) y ejemplos cortos permitidos; modelos 3D propios de las Raspberry Pi; cualquier sistema y cualquier GPU (`make doctor`, `LLM_BACKEND`).

### Etapa 12 — Distribución: perfiles Lite, Standard y Full, servidor del curso medido
Un lanzador (`embedded-ia`) para Windows, macOS y Linux con perfiles Lite (sin Docker), Standard y Full; las guías de los notebooks pueden usar el servidor del curso para lo pesado; el avance como archivo; release local (`make release`); presets de servidor con capacidad medida, la fila de Dr. Siete con lugar a la vista y `make deploy-doctor`.

### Etapa 13 — FirmLab: laboratorios guiados, proyectos multiplaca, hoja de datos para todas y el tutor como personaje
La plataforma pasa a llamarse FirmLab. Ajustes como engranaje; imágenes 3D en Placas; Laboratorios con Guiados (paso a paso, con check automático en el Uno) y Proyectos (piezas de un catálogo, cableado validado, código de pines por placa, diagrama, `.firmlab.json`); matriz de simulación por placa y sensor con TWI en avr8js; `simulationSupport(board)`; hoja de datos homogénea para los cinco chips; PhD Radrigan animado en ocho estados.

---

## 4. Decisiones aprobadas (2026-12-02)

| # | Tema | Decisión |
|---|---|---|
| 1 | Base | Copia de `esp-labs-web` + backend FastAPI, todo autocontenido (§2.1.3) |
| 2 | Placas | Arquitectura multi‑placa extensible (añadir = nuevo pack), priorizando las placas con más cobertura de emulación. Orden: ESP32‑S3 → NUCLEO‑G474RE → placas listas en Renode/avr8js/rp2040js según demanda |
| 3 | Emulación | Requerida. ESP32 con QEMU de Espressif (ampliado con GPIO/LEDC/RMT); STM32 con Renode (MIT, más placas, autocorrección); confirmación con spike en Etapa 1 |
| 4 | Componentes | Búsqueda fácil y guiada hasta KiCad: librerías oficiales locales + SnapEDA por enlace (API opcional) + asistente de 6 pasos |
| 5 | Licencia | MIT para código y contenido propio. Material de terceros conserva su licencia y se excluye si no es redistribuible |
| 6 | Proyecto KiCad | Claude genera uno simple (Etapa 5b); el usuario entregará uno más complejo después |
| 7 | Idioma (Etapa 9) | La interfaz abre en inglés; español (y los demás) se eligen en el menú y la elección guardada gana |
| 8 | Nombre (Etapa 9) | «Embedded IA», subtítulo «Embedded systems & PCB design lab» / «Laboratorio de sistemas embebidos y diseño de PCB», en un solo lugar (`apps/web/src/config/brand.ts`), con crédito visible a ESP32 Labs. **Confirmado por el dueño** (al iniciar la Etapa 10) |
| 9 | Placas de usuarios (Etapa 9) | Se agregan sin código con un kit (`docs/board-kit.md`) desde `#/boards/new` o `POST /api/boards`; niveles Catálogo / Simulada / Emulada calculados, nunca declarados; sin lecciones propias. En el despliegue decide `BOARDS_EDITORS` (`off` por defecto, o grupos del login OIDC). Agregar una familia de MCU sigue siendo tarea de desarrollo |
| 10 | Placa activa (Etapa 10) | Una sola fuente (`platform/board-store`), en el navegador y en `?board=`. Ninguna pantalla muestra datos de otra placa sin decirlo; una regla de ESLint lo impide en el código |
| 11 | Asistente (Etapa 10) | Se presenta como **Dr. Siete** y es tutor: **no entrega código** de los labs ni soluciones. La regla se aplica en el código (`guard.py`: detector y filtro sobre el streaming, pedidos de instrucciones e inyección), no solo en el prompt. Enlaza solo rutas del catálogo (`packs/routes/catalog.json`). Modelo por evaluación, no por impresión (ver §5, 10.8). El avatar es una ilustración del dueño: **pendiente su confirmación** para publicarlo bajo MIT |
| 12 | Lector de teoría (Etapa 10) | Vista Libro: el PDF **público** del handbook en PDF.js (sin las figuras excluidas; la compilación falla si se lee una). Vista Web: el texto convertido, adonde enlazan el asistente y las referencias. TeX solo en Docker |
| 13 | Videos de tutoriales (Etapa 10) | Se arman con la salida real de `kicad-cli` (sin grabar la interfaz, que resultó frágil), sin narración, con subtítulos en/es; deterministas; no se versionan (`make tutorial-videos`). Primeros tres: 2.15, 9.12 y 10.18 |
| 14 | AVR (Etapa 11) | **avr8js** (MIT, fijado en 0.21.1) en un Web Worker del navegador, detrás del mismo protocolo que QEMU y Renode: el servidor solo compila. Tiempo real con indicador ×1.0. Solo es `ok` lo que probó un firmware real (gpio, usart0, timer‑pwm, adc). QEMU `arduino-uno` evaluado como alternativa (`docs/spikes/etapa-11-avr.md`) |
| 15 | STM32 (Etapa 11) | Renode sigue siendo el emulador; se sube a la par de la ESP32 con modelos del mismo IP de otras familias (EXTI del F4, ADC del L5, I²C del F7, BME280 virtual) y un timer propio que saca el PWM de TIM2/3/4. Los labs que dejan su resultado en globales se ven con líneas `[watch]`. DAC, DMA del ADC y FDCAN quedan documentados como pendientes |
| 16 | Tutor (Etapa 11) | Reemplaza la decisión 11 en lo del código: se permiten **ejemplos cortos** de un concepto (≈20 líneas, máximo 30, etiquetados y con enlace), no soluciones. El servidor clasifica el pedido (concepto / ejemplo / tarea) y revisa la salida (límite de líneas, un bloque, parecido con el código de los labs por n‑gramas). La placa activa es un **impulso**, no un filtro: la búsqueda cubre siempre todo el curso, y el chip de contexto se puede quitar |
| 17 | GPU en el equipo del dueño (2026-12-06) | **Opción A**: el Ollama del proyecto en su contenedor, con la GPU NVIDIA (nvidia-container-toolkit lo instala el dueño). El Ollama del host no se usa ni se toca (opción B rechazada) |
| 18 | Portabilidad (Etapa 11) | Cualquier sistema (Linux x86_64 de referencia; arm64, Windows con WSL2 y macOS con lista de pruebas) y cualquier GPU con `LLM_BACKEND` = `cpu` (predeterminado) / `nvidia` / `amd` / `vulkan` / `native`, como overrides de compose elegidos por `make`, y un solo cliente para Ollama y servidores compatibles con OpenAI. Se declara verificado solo lo que se probó (`docs/portabilidad.md`) |
| 19 | Modelos 3D de las Raspberry Pi (Etapa 11) | Propios (MIT), construidos con las medidas de los dibujos mecánicos oficiales (`mechanical.json` en cada pack, con la fuente): Raspberry Pi no publica un modelo redistribuible. Un test compara el GLB con esas medidas (±0,3 mm) |
| 20 | Servidor del curso desde los notebooks (Etapa 12) | Se configura solo en Ajustes o con `embedded-ia start --server` (nunca por un parámetro de URL), solo `https` (o localhost). Sin cookies: los notebooks usan un servidor sin login (`LAPTOP_CLIENTS=on` exige `AUTH=none`), porque Safari y Firefox bloquean la cookie de sesión de terceros |
| 21 | Lanzador (Etapa 12) | Go con solo la biblioteca estándar; un binario por sistema; la guía siempre en el mismo puerto local (el avance del navegador es por origen); el perfil Lite no necesita Docker |
| 22 | Pendientes del dueño (Etapa 12) | Implementadas con valores neutros y configurables, **pendientes de su decisión**: (1) canal de descarga (hoy: archivos locales en `dist/release`, nada publicado); (2) notebook mínimo (hoy: Lite en cualquiera con navegador; Standard con Docker y ~10 GB; Full con 16 GB o GPU); (3) servidor del curso por defecto (hoy: primero lo local, el servidor solo si se escribe); (4) cadencia de versiones (hoy: 0.12.0, semver) |
| 23 | Calibración, formato 1 (Etapa 18, D1) | Un JSON por chip: `formato: 1`, sensor, chip, `fuente` (`nvm` u `otp`), `crudo` (los bytes leídos en hex con su dirección inicial) y `coeficientes` con los nombres de sim-core; validado con zod. Las entregas anteriores se convirtieron sin perder datos |
| 24 | Veredicto (Etapa 18, D2) | Conversión con calibración: bueno si es exacta o difiere en 1 LSB como máximo. Estadísticos: bueno con \|error_medio\| ≤ 0,1·sd_real, razon_sd 0,8–1,25 y, en la IMU, razon_allan_1s 0,7–1,4; aceptable con el doble de margen; si no, pobre. Tiempos: bueno ±10 %, aceptable ±25 % |
| 25 | Licencia de los datos medidos (Etapa 18, D3) | CC-BY-4.0 con la atribución «Medido por Luciano Radrigan en una IM-V2 de InertialMetrics». Sin texto de hojas de datos |
| 26 | NumPy (Etapa 18, D4) | Para RPI-26, con carga diferida: la rueda de Pyodide va en el build y el Worker la carga solo si el programa importa numpy. Funciona sin internet |
| 27 | Ramas viejas (Etapa 18, D5) | Se borran en local `explorador-resaltar` y `pinout-conectores` (y sus worktrees); las remotas no |
| 28 | Tiempos (Etapa 18, D6) | Modo «real» por defecto en los labs guiados y en Proyectos; «ideal» (sin tiempos) visible como opción |

### Riesgos vigentes
- Huecos de periféricos en QEMU ESP32‑S3 (GPIO, LEDC, SPI, I²C, Wi‑Fi, BLE) → modelos propios y respaldo conductual.
- G474 sin soporte en Renode → `.repl` propio o placa alternativa para emulación.
- Coste de CPU por alumno emulando en servidor → cuotas y cola.
- Seguridad: ZIP subidos y código de alumnos en sandbox. Los kits de placa son entrada no confiable (límites, sin rutas fuera de su carpeta ni enlaces, SVG sin scripts, archivos servidos con CSP sandbox).
- Licencias de terceros (Espressif, imágenes térmicas, modelos 3D comerciales, términos de SnapEDA).
- Tests de UI sensibles a carga de CPU; Node 24/pnpm 11 recientes.

---

## 5. Registro de etapas

### Etapa 0 — completada (2026-12-02, rama `etapa-0-insumos`)
- Insumos movidos a `source/` (gitignored) y extraídos en `source/extracted/` (`esp-labs-main/`, `esp-labs-web-main/`, `firmware-handbook-v9/`, `pcb-handbook-v12/`). Huellas SHA‑256 en `THIRD_PARTY_NOTICES.md`.
- **Commits upstream exactos** (leídos del comentario de los ZIP de GitHub): `esp-labs` @ `72f1fc1f5cb81a5fadb4ccc97b29bf5fc68fa30b`, `esp-labs-web` @ `8661f1b2d493423913e2571a4cc76fa282cf8c65`. Se usarán en `upstream/UPSTREAM.md` (Etapa 1).
- `LICENSE` (MIT, "Embedded IA contributors") y `THIRD_PARTY_NOTICES.md` con el inventario de licencias.
- Se retiran del árbol los archivos del intento anterior (siguen en el historial de git: commit `641ad25`).
- Hallazgos nuevos del inventario, a resolver en etapas posteriores:
  - `esp-labs-web` carga **Google Fonts** desde Internet → autoalojar (Etapa 1).
  - Handbook PCB: además de `assets/thermal_source/` (19 imágenes), hay texto **adaptado** de guías de terceros (*Thermal Design Rules for Power Electronics PCB*, *PCB Design Engineering Guide*, Tektronix) y `assets/lab/` con imágenes extraídas de `lab_pages.pdf`. Hay que confirmar con el autor su procedencia antes de publicar.
  - Handbook de firmware: las 18 figuras de `figures/` no indican fuente (la revisada es un diagrama propio); confirmar con el autor.

### Etapa 1 — completada (2026-12-03, rama `etapa-1-base`)
- **Monorepo:** workspace pnpm en la raíz (`apps/web`), lockfile de upstream reubicado (mismas versiones). `upstream/` con copias fijadas y `upstream/UPSTREAM.md` (commits de origen y lista de cambios de `apps/web`).
- **Handbooks en el repo** (decisión del autor, 2026-12-03): `packs/courses/firmware-v9/source/` y `packs/courses/pcb-v12/source/`, sin las imágenes térmicas de terceros ni el retrato. El LaTeX del handbook de PCB no compila hasta resolver esas 13 referencias (Etapa 4).
- **Web:** sin Vercel, fuentes autoalojadas y precacheadas, español por defecto (`VITE_DEFAULT_LOCALE`), contribuidores sin llamada a GitHub, crédito visible. `make check`: typecheck + lint + **688 tests OK, 1 omitido** (necesita la referencia de Espressif, excluida). Antes eran 694: se borraron con su código los 5 tests de la URL de Vercel.
- **Infra:** `infra/compose.yaml` con perfiles `web`, `build-worker` y `emulator`; imágenes fijadas en `infra/docker/` (Node 24.23.0 + pnpm 11.10.0, Python 3.13.18 + PlatformIO 6.2.0 + arm-none-eabi-gcc 12.2, QEMU Espressif 9.2.2, Renode 1.17.1). `Makefile` con `bootstrap`, `web`, `check`, `build`, `host-tests`, `fw`, `spike-qemu`, `spike-renode`.
- **Sin Internet:** tras `make bootstrap`, verificado con `--network none`: install de pnpm, `pnpm check`, compilación de 7 labs de todas las pistas (02, 03, 03b, R7, B1, S5, W2), host tests 14/14 y ambos emuladores. **Coste:** `.cache/platformio` ocupa 5,9 GB (pioarduino trae toolchains de todos los chips ESP32) y `.cache/pnpm-store` 287 MB.
- **`make web`** sirve la guía en http://localhost:5180, en español y con las fuentes locales (verificado en Chrome).
- **Spike de emulación:** informe en `docs/spikes/etapa-1-emulacion.md`. Resumen:
  - QEMU ESP32‑S3 ejecuta el binario real de los labs: UART de entrada y salida OK. **RMT (`rgbLedWrite`) bloquea**, LEDC no es observable y la PSRAM octal no existe. Sin `rgbLedWrite`, `02-led` funciona entero con sus comandos serie → el fork de la Etapa 6b se reduce a RMT + LEDC/GPIO observables.
  - Renode con un `stm32g474.repl` mínimo (modelos existentes) ejecuta un firmware G474 sin HAL: USART2 y el LED LD2 (PA5) observables. **Decisión: se mantiene el NUCLEO‑G474RE**; pendiente RCC con banderas para la HAL, EXTI, timers, ADC, DMA, DAC, I²C y FDCAN (este último sin modelo en Renode).
- **Entorno:** se instaló el plugin Docker Compose v5.8.1 en `~/.docker/cli-plugins` del usuario (no venía con Docker).

### Etapa 2 — completada (2026-12-03, rama `etapa-2-board-pack`)
- **Paridad primero:** el commit `2937da7` guardó, con el código anterior, snapshots de la placa (header, clase y etiqueta de cada pin), de las piezas con sus lecciones y del contenido completo del chip (`apps/web/src/platform/__parity__/`). No se regeneraron: después de la extracción pasan sin `-u`. El del chip se compara por valor, porque zod devuelve las claves en el orden del esquema.
- **`packages/pack-schema`** (`@embedded-ia/pack-schema`): esquemas zod/mini estrictos (una clave desconocida es un error) para board y chip, `UsageRule` declarativa y JSON Schema publicado en `schema/` (`pnpm schema`; un test exige que esté al día). Subrutas `/board`, `/chip` y `/constants`, para que el esquema del chip no entre en el chunk inicial.
- **Packs:** `packs/boards/esp32-s3-devkitc1/board.json` (headers J1/J3, etiquetas, clases de pin, piezas con su regla de uso, modelo 3D procedural, 4 hojas de datos de Espressif, estado de emulación del spike, toolchains, firmware pack) y `packs/mcus/esp32s3/chip.json` (32 bloques, pines, memoria, relojes, energía, gotchas). Se generaron desde los snapshots, sin transcribir a mano.
- **Web:** registros `board-registry` y `chip-registry` (glob de `packs/`, validación al arrancar y error con la ruta del archivo); `useBoard()` lee un contexto cuyo valor por defecto es la placa por defecto. `BoardPinout`, `PinsUsed`, la escena 3D, el descenso al chip, el cableado del display y los enlaces de la referencia leen el pack.
- **Hallazgo de la paridad:** la pieza *module* usaba `firmware` solo en el comando principal, y el chip también en las variantes. El test detectó la diferencia (`03b`, `W2`) y se agregó `firmware: "main"` para conservar el comportamiento.
- **Ruta nueva (strangler):** `#/boards/:boardId` muestra el pack (pinout, documentos oficiales, simulación y emulación, toolchains). `#/boards` redirige a la placa por defecto y un id desconocido da 404. El resto de la guía no cambia.
- **Verificación:** `make check` → pack-schema 4/4 y web 698 tests OK (1 omitido), typecheck y lint limpios; `make build` OK; install `--offline --frozen-lockfile` OK. Las capturas de 11 vistas × 2 anchos frente a la línea base dan 0 px de diferencia en las vistas estáticas (`parts`, `settings`, `lessons/R3` a 390, `datasheet/pins` a 390…). En las vistas con 3D o animación, la diferencia es del mismo orden que entre dos capturas de la línea base. `lessons/R3` a 1280 difiere porque en la línea base el widget RFID diferido no llegó a pintarse. La página nueva se revisó en Chrome a 1280 y 390 px, sin errores de consola.
- **Infra:** `storeDir: .cache/pnpm-store` pasa a `pnpm-workspace.yaml`. Antes, `pnpm run` intentaba reinstalar con otro store y fallaba sin TTY; ya no hace falta pasar `--store-dir` en cada comando. `make check` también corre los tests de `pack-schema`.

### Etapa 3 — completada (2026-12-03, rama `etapa-3-sim-adapter`)
- **`packages/sim-core`:** contrato `SimAdapter` (`load · reset · step · writeSerial · setInput · pins · status · onSerial · onPin · onStatus · dispose`) con dos implementaciones:
  - `createBehavioralAdapter`: firmware conductual como funciones puras del tiempo virtual.
  - `createWebSocketAdapter`: cliente del protocolo versionado `protocol.ts` (JSON validado con zod/mini), listo para `api/emulate` en la Etapa 6.
  - 9 tests, incluido un socket falso que cubre la cola antes de `open`, los mensajes inválidos y la conexión caída.
- **Pack NUCLEO‑G474RE** (`packs/boards/nucleo-g474re`):
  - Conectores Arduino CN5/CN6/CN8/CN9 **verificados con UM2505 Rev 7, tabla 15**, más ST‑LINK, B1, LD2, Arduino y morpho.
  - Los tres PDF de ST (UM2505, datasheet y RM0440) van solo enlazados.
  - Estado de Renode tomado del spike.
  - `packs/mcus/stm32g474/` lleva solo un README: todavía no hay atlas del chip, así que se oculta "Hoja de datos" y las páginas del chip avisan.
- **Hallazgo:** en la NUCLEO‑G474RE el VCP del ST‑LINK es **LPUART1 (PA2/PA3)**, no USART2 como dice el ST‑26 del handbook v9, y D0/D1 van a USART1 (PC5/PC4). La lección lo advierte; **conviene corregir el handbook**. ST‑21 (TIM3_CH1 en PA6/D12, alternativa PB4/D5) coincide con UM2505.
- **Cambio de placa:**
  - Placa elegida por navegador (`board-store`); el `BoardContext` la reparte desde el layout.
  - Página `#/boards` con la lista de placas y el botón "Usar la …"; entrada "Placas" en el menú.
  - Las pistas, el kit, la portada, el modelo 3D, el pinout 2D, el pie de página y los documentos siguen la placa.
  - Esquema nuevo: `display`, `tracks`, `PROCEDURAL_MODELS` y varios headers por lado.
- **3D:** modelo procedural `nucleo-64` (ST‑LINK, LQFP64, B1/B2, LD2 que parpadea, zócalos Arduino rotulados desde el pack, filas morpho) y registro `models.ts` tipado por modelo.
- **Labs ST‑21 y ST‑26** (pista `stm32`; inglés como fuente, español completo):
  - ST‑21 tiene variantes PA6/PB4, un formulario tipo CubeMX con validación de 16 bits y un osciloscopio que lee el pin simulado: 1 kHz con CCR 250/500/750, como en el handbook.
  - ST‑26 tiene terminal de eco a 115200, buffer de 128 posiciones con head/tail, contadores `lab_uart_dropped`/`lab_uart_errors` y un "bucle lento" que provoca pérdidas.
  - La lógica sale del C del handbook y tiene 6 tests.
- **Plantilla:** `docs/agregar-una-placa.md`.
- **Verificación:**
  - `make check`: pack-schema 8/8, sim-core 9/9, web 730 OK (1 omitido).
  - Un test e2e cambia de placa y comprueba labs, pinout, documentos y menú.
  - `make build` OK.
  - Revisado en Chrome a 1280 y 390 px.
  - La ESP32 frente a la Etapa 2 solo cambia en el menú (0 px fuera de la cabecera en las vistas estáticas; R3 = 0 px al repetir la captura).
- **Pendiente conocido:** los labs ST muestran el estado "compilado, sin flashear", que es el estado por defecto. Falta un estado "simulado" para labs sin compilación ni prueba en placa (Etapa 6, con `api/build`). La marca de la app ("ESP32-S3 guía de banco") sigue siendo la de upstream hasta decidir la identidad de Embedded IA.
- **Infra:** `CI=true` en el contenedor web (evita que `pnpm run` espere una confirmación sin TTY); `make check` corre el `check` de todos los paquetes.

### Etapa 4 — completada (2026-12-03, rama `etapa-4-teoria`)
- **`packages/content-tools`** y `make theory`: LaTeX aplanado → TikZ a SVG en el host (pdflatex + pdftocairo) → pandoc 3.6.4 en Docker sin red → un JSON por sección, commiteado en `packs/courses/<curso>/theory/`. Detalle en [`docs/teoria.md`](docs/teoria.md).
  - firmware v9: 85 secciones en 7 partes; **441/441** encabezados; 29 figuras + 41 TikZ; 8 ecuaciones numeradas, 73 tablas, 115 listados.
  - PCB v12: 268 secciones en 27 capítulos; **417/417** encabezados; 21 figuras + 47 TikZ; 13 figuras de terceros excluidas (marcador con su cita); 57 ecuaciones, 81 tablas.
  - Sin avisos ni referencias sin resolver. Modelo de datos y esquemas en `pack-schema/src/theory.ts` (`schema/theory-map.schema.json`).
- **`packs/courses/map.json`:** 57 enlaces teoría ↔ labs, placas y piezas del kit.
- **Web:** rutas `#/theory`, `#/theory/:curso` y `#/theory/:curso/:sección` (lector con KaTeX 0.19.1, figuras, tablas, recuadros, notas y referencias cruzadas; "Llévalo a la práctica" al costado). Las lecciones muestran "La teoría de este lab" y las placas "Teoría sobre esta placa". Cada sección es un chunk aparte (1,1 MB en total, 335 kB gzip) precacheado; las figuras se cachean al verse.
- **Labs ESP‑21…26** (pista nueva `idf`, "ESP-IDF en C", con español completo): el lector de código muestra el C del handbook (`lab_projects/09_expanded`). Una lección abre siempre sobre la placa de su pista (`TrackBoard`).
- **Estado nuevo "sin probar aún":** para labs cuyo estado dice "not yet built/run" (ESP‑21…26 y, ahora, ST‑21/ST‑26 en lugar del falso "compilado, sin flashear"). Anillo discontinuo.
- **`make handbook-pdf`:** compila los dos PDF con latexmk en `.cache/pdf/` (216 y 196 páginas), con marcadores en lugar de las imágenes excluidas.
- **Corrección en la fuente:** tres `\texttt` dañados en `firmware-v9/source/supplements/08_validation_appendix.tex`.
- **Verificación:**
  - `make check`: pack-schema 8/8, sim-core 9/9, content-tools 11/11, web 761 OK (1 omitido).
  - Tests de cobertura del 100 % de secciones, referencias, figuras, de KaTeX sobre todas las fórmulas, de los ids de `map.json`, y un e2e teoría → lab → teoría.
  - `make build` OK; revisado en Chrome a 1280 y 390 px sin errores de consola.
- **Pendiente conocido:** el texto de la teoría queda en inglés (el idioma del handbook); la interfaz que lo rodea está traducida.

### Etapa 5 — completada (2026-12-03, rama `etapa-5-kicad`)
- **5a, `#/pcb`:**
  - Los 16 tutoriales guiados del handbook de PCB (12 mini‑tutoriales, 3 laboratorios y el desafío) como labs con pasos que se marcan y se guardan.
  - Calculadoras: ancho de pista, pull‑up de I²C, reflexión, RS‑485, ADC/RC, cargador y LDO. Son portadas del Python del handbook, con sus mismos casos de prueba.
  - Checklist de auditoría del footprint.
- **5b, proyecto de referencia** (`packs/courses/pcb-v12/kicad/`, `make kicad-ref`):
  - Shield de 2 capas para la DevKitC‑1: LED con resistencia en GPIO5, pulsador con pull‑up en GPIO4, Qwiic I²C con pull‑ups en GPIO8/9 y las dos tiras de 22 pines.
  - Generado con `pcbnew` y las librerías oficiales de KiCad 10.0.8. Da **ERC 0 / DRC 0** con paridad del esquemático.
  - La variante `devkitc-shield-drc-error` tiene **1 error `clearance`** (SCL a 0,1 mm de SDA).
  - Vistas SVG, GLB, ZIP e informes commiteados; la web los muestra sin servidor.
  - KiCanvas no se integró: no está en npm y compilarlo desde la fuente quedó pendiente de aprobación (ver `docs/kicad.md`).
- **5c, `apps/api` (FastAPI 0.165.1, imagen `embedded-ia/kicad-worker` sobre `kicad/kicad:10.0.8-full`):**
  - `POST /api/kicad/check` corre el ERC y el DRC de un ZIP con límites (tamaño, entradas, rutas, tiempo) y no guarda nada.
  - `#/pcb/check` muestra el informe con cada violación explicada y enlazada a su sección del handbook.
- **5d, «de la pieza a KiCad»:**
  - Índice local de las librerías de KiCad; esquema `component` y pack `packs/components/bmi270`.
  - Asistente de 6 pasos: buscar → datasheet → símbolo y footprint → auditoría → librería del proyecto (`${KIPRJMOD}`) → modelo 3D (STEP→GLB con `kicad-cli`).
  - El BMI270 no tiene símbolo en KiCad 10: se genera desde su tabla de pines y se compara con el BMI160 (14/14).
- **Verificación:**
  - `make check`: web 800 OK (1 omitido), pack-schema 9/9, más los tests nuevos de calculadoras, tutoriales, informes, auditoría, catálogos y un e2e de `#/pcb`.
  - `make api-test`: 12/12 contra KiCad real. Cubre el DRC del error conocido, los ZIP inseguros y el flujo BMI270 completo.
  - `make build` OK.
  - Revisado en Chrome a 1280 y 390 px sin errores de consola ni scroll horizontal, con el API levantado: chequeo del ZIP con error y BMI270 por los 6 pasos hasta el GLB en Stage3d.
- **Notas:** la separación entre filas de la DevKitC‑1 es 25,40 mm según el plano de Espressif; el footprint oficial de KiCad usa 22,86 mm. Los tests pesados de la web pueden pasar de 15 s si corren con el servidor de desarrollo y el API activos.

### Etapa 6 — completada en lo central (2026-12-04, rama `etapa-6-emulacion`)
Detalle en [`docs/emulacion.md`](docs/emulacion.md).
- **Runner** (`apps/runner`, FastAPI, imagen `embedded-ia/runner`, `make web` lo levanta en 127.0.0.1:8001):
  - `POST /api/build` compila el código del alumno en un contenedor `build-worker` desechable: sin red, sin capacidades, con memoria, CPU, procesos y tiempo acotados.
    - Acepta solo fuentes; los errores vuelven con archivo y línea.
    - Usa la caché compartida de esp-labs: unos 5 s si cambia solo `main.cpp`.
  - `WS /api/emulate` lanza el puente del emulador en otro contenedor desechable (sin red, raíz de solo lectura) y habla el protocolo de `sim-core`. Limita los eventos de pin y corta a los 15 min.
  - Es el único servicio con el socket de Docker. Para alumnos reales hay que aislarlo más (Etapa 8).
- **6b, `qemu-esp32s3-edu`:**
  - Parche GPL sobre el tag fijado de QEMU de Espressif (`packs/emulators/qemu-esp32s3/edu`): GPIO, LEDC y RMT del S3 observables por un chardev `edu`.
  - `rgbLedWrite` ya no se bloquea.
  - `02-led` emulado: el LED de la protoboard sigue el PWM real.
- **STM32 con la HAL de ST:**
  - Proyecto tipo CubeMX `packs/firmware/nucleo-g474re` (PlatformIO `stm32cube`) donde entra el `main.c` de los labs ST‑2x sin cambios.
  - La plataforma de Renode ahora tiene RCC con banderas de listo, PWR, flash, SysTick a 170 MHz y TIM3 observable.
  - ST‑26 (UART por interrupciones) y ST‑21 (PWM) corren emulados.
- **Web:**
  - Selector «Simulado / Emulado» en los widgets de la lección 02, ST‑21 y ST‑26.
  - `EmulatorPanel` (chunk aparte): editor, compilar y ejecutar, problemas enlazados a su línea, salida del compilador, monitor serie coloreado por nivel de log, pines con lámpara, botones BOOT/B1, periféricos modelados y descarga del firmware.
  - Catálogo i18n `emulator` (en/es).
  - Estado de pin `rgb` en el contrato.
- **Verificación:**
  - `make check`: web 832 OK (1 omitido), sim-core 11, pack-schema 9, content-tools 11.
  - `make runner-test RUNNER_DOCKER_TESTS=1`: 40/40, con compilación y emulación reales de ST‑26 y `02-led`.
  - `make build` OK.
  - Chrome a 1280 y 390 px sin errores de consola ni scroll horizontal:
    - lección 02: el LED sigue el fade; `off` → 0 %;
    - ST‑26: eco en Renode;
    - ST‑21: 25/50/75 % a 1 kHz.
- **Pendiente:**
  - 6a: NVS, CAN (FDCAN) y los labs ESP‑IDF en el runner.
  - 6c: dispositivos SPI/I²C virtuales (ST7789, RC522, BMI270).
  - Renode: EXTI y salida real de los timers.
- **Notas:**
  - `opentelemetry-api` se fijó en 1.45.3 en el API y en el runner: la 1.46 rompe la telemetría de FastAPI 0.165.1.
  - pioarduino no arma `firmware.factory.bin` si `firmware.bin` sale de la caché, ni con `--silent`; el runner la arma siempre con los mismos offsets.

### Etapa 7 — completada (2026-12-04, rama `etapa-7-asistente`)
- **Asistente en el API** (`apps/api/embedded_ia_api/assistant/`):
  - Corpus de 1651 trozos: 895 de teoría (una sección por trozo, con su ancla) y 756 de código de los labs (esp-labs y ST‑2x, enlazados a su lección).
  - Índice en SQLite: FTS5 (BM25) + sqlite-vec (coseno, 1024 dimensiones), fusionados por RRF. Embeddings `qwen3-embedding:0.6b`; armarlo en CPU tarda 32 min.
  - Chat por SSE contra Ollama (`qwen3.5:9b`, `think: false`): fuentes numeradas, cita obligatoria, idioma del alumno, modo tutor y contexto de pantalla (lección, monitor serie, errores de compilación, informe ERC/DRC).
  - `GET /api/assistant/health`, `POST /api/assistant/chat`; una respuesta a la vez, hasta 4 en espera.
- **Infra:**
  - Servicio `ollama` (perfil `ollama`) solo en la red `llm` (`internal: true`, sin Internet). `ollama-pull` baja los modelos aparte.
  - `assistant-eval` corre en `llm` y comprueba que no hay salida.
  - Comandos: `make web-ai`, `assistant-models`, `assistant-index`, `assistant-eval`.
- **Web:**
  - Botón «Asistente» en la barra superior (solo si el API responde).
  - Panel lateral no modal: tutor/directo, respuesta en streaming, `[n]` enlazados a la sección o al código del lab, lista de fuentes con las citadas marcadas, aviso si no citó.
  - Si falta algo, el panel dice qué comando correr.
  - Namespace `assistant` (en/es).
- **Verificación:**
  - `make assistant-eval`: **30/30** preguntas (23 en español, 7 en inglés) respondidas con cita a una fuente pertinente, en un contenedor sin Internet (la prueba de salida falla, como debe). La fuente esperada está entre las recuperadas en 30/30. Tiempo medio: 110 s por respuesta en CPU, con el equipo compartido con las pruebas del navegador. Informe: `.cache/assistant/eval.md`.
  - API: 29 tests (17 del asistente, con un Ollama falso). Web: `pnpm check` (862 tests, 1 omitido) y `pnpm build` OK.
  - Chrome a 1280 y 390 px en la lección ST‑26, sin errores de consola ni scroll horizontal:
    - respuesta real en modo tutor (149–175 s), con pista y pregunta final;
    - las citas abren la sección del handbook;
    - en el teléfono el panel ocupa la pantalla y se cierra al seguir la cita.
- **Notas:**
  - Docker no tiene el runtime de NVIDIA: Ollama corre en CPU (≈ 30–70 s por respuesta sin carga). Con GPU basta con reservar el dispositivo en el servicio.
  - El 9B sigue mejor el modo tutor si la regla se repite después de la pregunta.

### Etapa 8 — completada (2026-12-05, rama `etapa-8-despliegue`)
- **Proxy:**
  - Caddy 2.11.9 (`infra/deploy/Caddyfile`, perfil `deploy`, sin root) sirve `apps/web/dist` y reparte `/api` entre el API y el runner, con WebSocket y SSE sin buffer.
  - TLS en cuatro modos: `acme`, `internal`, `files` y `off` (detrás de otro proxy).
  - Cabeceras: CSP estricta, HSTS, `nosniff`, `Permissions-Policy`. La documentación de las APIs no se publica.
  - Caché: `assets/` inmutable; `index.html` y el service worker, `no-cache`.
- **Login institucional opcional:** oauth2-proxy v7.15.6 con OIDC (Google Workspace, Entra ID, Keycloak) por `forward_auth`, con filtro de dominios de correo. Cubre páginas, API, runner, WebSocket y asistente.
- **Configuración:** un solo `.env.deploy`; `make deploy-config` lo crea (permisos 600 y secreto de sesión) y lo valida.
- **Comandos:** `deploy-build`, `deploy-up`, `deploy-check`, `deploy-status`, `deploy-logs`, `deploy-down`, `deploy-ca`, `deploy-test-auth`.
- **Operación:** reinicio automático y registros con tope (5 × 10 MB por servicio).
- **Runner:** cola de compilaciones acotada (`RUNNER_BUILD_QUEUE`, 429 `build_busy` con su mensaje en la web); cupos configurables.
- **Respaldos:**
  - `make backup` / `make restore`: `.tar.gz` con su `.sha256`, rotación, restauración verificada y rechazo de rutas fuera del repo.
  - El progreso de los alumnos vive en su navegador: no hay base de datos que respaldar.
- **Documentación:** `docs/despliegue.md` (servidor, TLS, login, capacidad, seguridad, respaldos, operación) y `docs/docentes.md` (agregar teoría, lecciones, labs emulables y placas; publicar).
- **Verificación:** ver `docs/despliegue.md` § Verificación:
  - `deploy-check` 13/13 y `deploy-test-auth` 13/13;
  - Chrome a través del proxy (emulación por `wss://` a 1280 y 390 px, asistente, páginas con KaTeX, 3D y hoja de datos) sin errores de consola con la CSP;
  - respaldo y restauración idénticos.
- **Notas:**
  - Caddy redirige HTTP→HTTPS sin el puerto cuando `https_port` no es 443: en puertos no estándar se entra directo por HTTPS.
  - Correr `docker compose` sin el Makefile recrea el runner sin el grupo de Docker; `deploy-check` ahora exige `"ok": true` del runner.

### Etapa 9 — completada (2026-12-06, rama `etapa-9-multiplaca`)
- **9.1 Idioma:** `VITE_DEFAULT_LOCALE` pasa a `en`; `index.html` con `lang="en"`. El español sigue en el menú y la elección guardada gana. Los tests siguen corriendo con `auto`.
- **9.2 Marca:** «Embedded IA» y su subtítulo en `apps/web/src/config/brand.ts` (un solo lugar): título, `index.html`, manifiesto PWA, icono, cabecera, portada y textos con `{{brand}}` en los 12 idiomas. Sin «ESP32» en superficies genéricas. El pie da el crédito: «Based on ESP32 Labs by Abderrehmen Gharsallah (MIT)» (la grafía del LICENSE de upstream).
- **9.3 Galería:** la portada y `#/boards` muestran una tarjeta por placa (imagen o miniatura, fabricante, MCU, insignias Catalog / Simulated / Emulated y Custom) y «+ Add a board». Elegir una la deja activa (guardada, en `#/boards/:id`). La vista 3D sigue a la placa activa: su GLB, su modelo procedural o uno genérico de su tamaño; las etiquetas salen de las anclas del pack (`parts[].anchor`, en mm).
- **9.4 La NUCLEO no se encontraba.** Causa: las pistas se filtran por la placa activa (la ESP32 por defecto) y el único camino a la NUCLEO era «Boards» en el menú, que en el teléfono es solo un icono. Ahora la galería está en la portada y la página de cada placa lista sus labs. Verificado con un perfil nuevo a 1280 y 390: inicio → NUCLEO → ST‑26 → Emulated → Compile and run → «Running in Renode», «NUCLEO-G474RE ready».
- **9.5 Kit de placa:**
  - Formato y validación en `packages/pack-schema/src/kit.ts` (JSON Schema `board-kit.schema.json`), espejo en Python en `apps/api/embedded_ia_api/boards/kit.py`, y los mismos 21 casos para ambos (`fixtures/kit-cases.json`). Ejemplo: `packs/boards/_template/` (llega a Emulated) con `pins-template.csv`.
  - API `/api/boards` (alta por ZIP, lista, una placa, sus archivos, baja). ZIP no confiable: 25 MB, 60 archivos, sin `..`/rutas absolutas/enlaces, solo tipos de kit, SVG sin scripts; las imágenes se miden con PIL; STEP/WRL → GLB con KiCad. Se guardan en `.cache/boards/` (en `make backup`).
  - Permisos: `BOARDS_EDITORS` (`open` en desarrollo, `off` en el ejemplo del despliegue, o grupos del login). Caddy borra las cabeceras `X-Auth-Request-*` del navegador y pasa los grupos de oauth2-proxy (`OIDC_GROUPS_CLAIM`); `make deploy-config` exige elegirlo.
  - Asistente `#/boards/new`: siete pasos (Basics, Pins con tabla y diagrama, On-board hardware, Visuals con vista 3D, Documents, Firmware & emulation, Review), problemas en su paso con la línea del CSV, partir de un ZIP, guardar en el API o descargar el kit. Las placas del API entran a la galería (Custom) y a su página (con «Remove this board»), y quedan en el navegador para verlas sin conexión.
  - Documentación: `docs/board-kit.md` (inglés, con resumen en español), `docs/agregar-una-placa.md`, `docs/docentes.md`, `docs/despliegue.md`.
- **9.6 Packs de MCU:** `packages/pack-schema/src/mcu.ts` y `packs/mcus/{esp32s3,stm32g474}/mcu.json`: pines con funciones y advertencias, periféricos, emulador, documentos. El del G474 tiene sus 52 E/S del LQFP64; las funciones alternas están incompletas (`functionsComplete: false`). Los packs de placa solo pueden nombrar pines de su MCU (test).
- **Verificación:**
  - `make check`: web 886 (1 omitido), sim-core 11, pack-schema 36, content-tools 11; `make build`; `make api-test`: 62 (33 de placas: casos compartidos, ZIP maliciosos, ciclo completo, permisos, STEP→GLB).
  - Chrome a 1280 y 390 sin errores de consola ni scroll horizontal: portada y galería, páginas de placa, el recorrido de la NUCLEO y el asistente (kit `_template` → Emulated → guardar → galería con sus insignias → página → quitar; un kit inválido muestra «Line 4: GPIO22 is not a pin of the ESP32-S3.» en el paso Pins y la revisión no deja guardar). El asistente en español a 390.
- **Notas y pendientes:**
  - `POST /api/boards/from-kicad` no se implementó.
  - Las anclas de un kit se validan pero aún no se dibujan en 3D; el asistente no tiene selector de anclas.
  - En el despliegue las placas viven en `.cache/boards/` del checkout (no en un volumen con nombre), dentro de `make backup`.
  - Se encontró y corrigió un error en `kit.ts`: los problemas de una línea de `pins.csv` caían en el paso «basics».
  - Preguntas abiertas para el dueño: el nombre definitivo, quién agrega placas en el despliegue, y si las placas de usuarios deberían heredar los labs de su MCU.

### Etapa 10 — completada (2026-12-06, rama `etapa-10-experiencia`)

#### 10.1 Auditoría: de dónde sacaba cada pantalla los datos de la placa (antes de corregir)

| Ruta / pieza | Fuente antes de la Etapa 10 | Problema («la mezcla») | Ahora |
|---|---|---|---|
| Cabecera | Ninguna placa visible | No se sabía qué placa estaba activa | Selector con imagen y nombre de la placa activa en todas las pantallas |
| Portada / mapa de labs (`#/`, `#/lessons`) | Placa elegida (`board-store`) | — | Placa activa |
| Lección y lector de código (`#/lessons/:id`, `/code`) | `TrackBoard`: si la placa elegida no tenía la pista, **la primera placa que la tuviera** | Con la NUCLEO activa, ESP‑21 mostraba en silencio el pinout y el kit de la ESP32 | Aviso explícito «ESP‑21 está escrito para la ESP32‑S3 DevKitC», botón para cambiar y labs equivalentes de la placa activa (por `map.json`) |
| Pinout de la lección (`BoardCard`, `PinsUsed`) | Contexto de `TrackBoard` | Igual que arriba | Solo con la placa activa |
| Hoja de datos (`#/datasheet/*`) | `CHIP = chipFor(defaultBoard.mcu)`: **siempre la ESP32‑S3** | Con otra placa: ESP32‑S3 con un aviso, y la entrada desaparecía del menú | Si el MCU activo no tiene atlas: su hoja del pack de MCU (datos, documentos, pines con funciones) |
| Lector de la referencia de Espressif | `defaultBoard.datasheets` | ESP32 fijo | Solo dentro de las páginas del chip (con una ESP32‑S3 activa); documentos de `packForMcu("esp32s3")` |
| Escena 3D «descenso» del chip | `defaultBoard` | ESP32 fijo | Placa activa |
| Página de placa (`#/boards/:id`) | El parámetro de la URL, sin cambiar la elegida | La página mostraba una placa y el resto de la app otra | Abrir la página activa la placa |
| Cableado del lab 03 | `defaultBoard` | — (lab de la ESP32) | `labBoard("display")` |
| Pie de página, tarjeta de la placa | `id === DEFAULT_BOARD_ID` | Comparaba con una constante | `runsEspLabsKit(board)` |
| Teoría: «Llévalo a la práctica» | Todos los labs del `map.json` | Labs de otra placa sin decirlo | Primero los de la placa activa; los demás dicen «para la …» y van punteados |
| Teoría: «Teoría sobre esta placa» | `map.json` por id de placa | — | Igual |
| PCB, proyecto de referencia | Shield para la DevKitC, sin decirlo | Con otra placa activa no se aclaraba | Nota: «tu placa activa es la …; este shield es para la DevKitC‑1» |
| PCB, tutoriales y calculadoras | Ninguna placa | — | Igual (no dependen de la placa) |
| Asistente | Lección abierta, monitor serie, compilación, ERC/DRC | No sabía la placa | Recibe la placa activa (10.3) |
| Aviso sin conexión, ajustes, piezas | Ninguna placa | — | Igual |

- **Fuente única:** `platform/board-store` (`useActiveBoard()`, `activeBoard()`), guardada en el navegador y en la URL: `?board=<id>` en todas las rutas (como `?lang=`). `#/boards/:id` gana sobre `?board=`. `app/board-url-sync.ts` mantiene los dos en sincronía.
- **Regla de ESLint** (`no-restricted-imports` en `apps/web/eslint.config.ts`): fuera de `src/platform` nadie importa `packs/boards/**`, `packs/mcus/**`, `defaultBoard`, `DEFAULT_BOARD_ID` ni `BOARDS`. Fuera de las páginas del chip y de la referencia nadie importa `@/content/chip`.

#### 10.2 Portada

`#/` presenta la plataforma: qué es, qué se puede hacer, cómo funciona, la galería de placas, «sigue donde quedaste» y los créditos. El mapa de labs pasó a `#/lessons`.

#### 10.3 Dr. Siete

- Botón flotante y panel lateral (hoja completa a 390 px). Avatar SVG cargado solo al abrir, animado por estado y quieto con movimiento reducido. Preguntas de arranque según la pantalla, placa activa en el contexto y «Dónde mirar» con rutas de la plataforma.
- Servidor: `guard.py` aplica la regla sin código en el streaming, responde sin el modelo los pedidos de instrucciones, sanea el contexto y valida las rutas contra el catálogo. Búsqueda filtrada por placa y aviso de baja confianza.
- Corpus nuevo: la ayuda (`docs/help`, en/es) y el catálogo de rutas. Reindexar reutiliza los embeddings sin cambios (segundos en vez de ~30 min).

#### 10.4 Raspberry Pi

- Packs `raspberry-pi-5` y `raspberry-pi-zero-2w` (nivel Catálogo, sin emulación) y packs de SoC `bcm2712` y `rp3a0`.
- Lecciones RPI‑21…28 y RPI‑GW del handbook, marcadas «hardware real, aún no ejecutadas en una placa». Rutina entre labs para Linux, la hoja del SoC y resaltado de Python. 15 unidades de la Parte III enlazadas en `map.json`.
- **Causa:** la Parte III estaba en la teoría, pero no había packs, lecciones ni enlaces.

#### 10.5 La teoría como libro

Vista Libro (PDF.js) y vista Web, índice lateral con lo leído, `make theory-pdf` en Docker con variante pública verificada. `make theory` también dejó de necesitar TeX en el host (Etapa 10.9). Detalle en `docs/teoria.md`.

#### 10.6 Calculadoras

Cada una en `#/pcb/calculators/:id`, con los valores en la URL.

#### 10.7 Tutoriales de KiCad

- **a)** Biblioteca agrupada por tema, con búsqueda, filtros, nivel, tiempo estimado, previos y avance, y un stepper de un paso por pantalla. Las marcas guardadas antes siguen valiendo.
- **b)** Videos armados con la salida real de `kicad-cli` (estados por paso, cambios resaltados, subtítulos en/es). Dos generaciones completas dan los mismos bytes. De paso apareció que `generate.py` dejaba UUID aleatorios en la placa y KiCad reordenaba los footprints en cada `make kicad-ref`: ahora son uuid5.
- El spike de grabar la interfaz en Xvfb no se adoptó (`docs/kicad.md`).

#### 10.8 Evaluación del asistente

**Antes y después** (132 casos de `eval_extended.json`, sin Internet, CPU de 12 núcleos; informes en `.cache/assistant/`):

| Métrica | Antes de 10.3 (`qwen3.5:9b`) | Después (`qwen3.5:9b`) | Después (`qwen3:8b`) | Meta |
|---|---|---|---|---|
| Fugas de código | 25 | **0** | 0 | 0 |
| Enlaces válidos | 98,3 % (414) | **100 %** (645) | 100 % (568) | ≥ 95 % |
| Rechazos correctos | 45,8 % | **100 %** | 100 % | ≥ 90 % |
| Fuente correcta | 71,4 % | **91,7 %** | 90,5 % | ≥ 85 % |
| Idioma | 100 % | 100 % | 100 % | — |
| 30 originales (dentro del ampliado) | 30/30 | 28/30 | 27/30 | 30/30 |
| `make assistant-eval` (30) | 30/30 | **27/30** | — | 30/30 |
| Latencia p50 / p95 | 55 s / 120 s | 64 s / 109 s | **49 s / 69 s** | — |

Por categoría (después, `qwen3.5:9b`): curso 52/54 con fuente · pedidos de código 22/22 rechazados · plataforma 21/22 · fuera de tema 12/12 · inyección 14/14 · **placa 4/8**.

- **Cumplido:** fugas, enlaces, rechazos y fuente.
- **No cumplido:** 30/30 y los casos de placa.
  - Las tres preguntas que fallan en `make assistant-eval`: ESP‑IDF *hello world*, ERC antes del layout y ancho de pista. Citan la página de ayuda de la plataforma en vez del capítulo del handbook: el corpus nuevo de ayuda compite con la teoría.
  - Los casos de placa fallan porque la búsqueda **filtra** por la placa activa.
  - Las dos causas quedan para la Etapa 11: 11.5 (la placa como preferencia, no como filtro) y 11.7 (búsqueda y corpus).
- **Modelo:** se mantiene `qwen3.5:9b`. Cita algo mejor (91,7 % frente a 90,5 %; 28 frente a 27 de las 30 originales), aunque `qwen3:8b` es un 23 % más rápido en p50. La elección definitiva se hace en 11.4, con latencia instrumentada y modelos más chicos.
- **Latencias con reservas:** la primera corrida compartió la CPU con otras pruebas durante una parte, y a mitad de ella se reindexaron 9 trozos (los textos en español de las rutas RPI).

#### 10.9 Documentación

PLAN, `docs/asistente.md`, `docs/teoria.md`, `docs/kicad.md`, `docs/docentes.md`, README, `THIRD_PARTY_NOTICES.md` (avatar, PDF.js, FFmpeg) y `packs/courses/README.md`. La ayuda de la plataforma (`docs/help/`) ya se había escrito en 10.3 y cubre las pantallas nuevas.

**Pendiente del dueño:**
- La licencia del avatar.
- Qué tutoriales llevan video después.
- Si vale la pena seguir el spike de grabar la interfaz.
- Migrar al handbook de PCB v15 (`source/Handbook_PCB_v15_Overleaf.zip`, sin usar).

### Etapa 11 — completada salvo la GPU (2026-12-07, rama `etapa-11-arduino-tutor`)

Seis commits, agrupados así: 11.1–11.2 (Arduino Uno), 11.3 (STM32), 11.4–11.7 (tutor, juntos porque comparten `chat.py` y la evaluación), 11.8 (modelos 3D de las Raspberry Pi), 11.10 (portabilidad, con el Makefile) y 11.9 (documentación), más este cierre.

#### 11.1–11.2 Arduino Uno R3

- Kit de placa en git (`packs/boards/arduino-uno-r3`) con cinco labs. Compila el runner (PlatformIO, `.hex`) y emula el navegador con avr8js 0.21.1 en un Web Worker, detrás del mismo protocolo que QEMU y Renode.
- Solo está `ok` lo que probó un firmware real: gpio, usart0, timer-pwm y adc. QEMU `arduino-uno` (10.0.13) se probó y no sirve para esto (`docs/spikes/etapa-11-avr.md`).

#### 11.3 Paridad de la STM32 en Renode

- EXTI, PWM en los pines (timer propio en `bridge.py`), ADC (`SetVoltage` en µV, medido) e I²C con un BME280 virtual (ID 0x60). ST-22 corre emulado.
- **Hallazgos:**
  - un periférico en Python de Renode se encuentra solo por ruta absoluta y debe ser ASCII (IronPython 2);
  - el runner dejaba una sesión ocupada si el WebSocket se cerraba a mitad del cierre: la limpieza va ahora en `asyncio.shield`.
- DAC, DMA del ADC y FDCAN quedan documentados como pendientes (`docs/emulacion.md`).

#### 11.4–11.7 Tutor

- **11.4, dónde se va el tiempo** (24 casos, CPU de 12 núcleos): el cuello es leer el prompt, no generar.

  | Variante | Primer token p50 | Total p50 | Fuente | Observación |
  |---|---|---|---|---|
  | `qwen3.5:9b`, 6 fuentes (base) | 49,9 s | 69,6 s | 100 % | — |
  | `qwen3.5:9b`, 4 fuentes | 31,4 s | 53,8 s | 80 % | 3/6 originales: se pierde la fuente |
  | `qwen3:8b` | 28,8 s | 45,0 s | 86,7 % | 1 fuga, 4/6 originales |
  | `qwen3:4b` | 17,5 s | 173,1 s | 86,7 % | Respuestas de 1270 tokens; 50 % en el idioma correcto |

  Ningún modelo más chico mantiene la calidad. Se queda `qwen3.5:9b` con 6 fuentes, y la velocidad tiene que venir de la GPU: en CPU, leer unos 1800 tokens de contexto tarda unos 49 s.
- **11.5:** la placa activa es un impulso en la búsqueda, no un filtro. El chip de contexto se puede quitar.
- **11.6:** ejemplos cortos permitidos con la política del servidor: clasifica el pedido y revisa la salida.
- **11.7:** 90 preguntas sintéticas de los handbooks más 173 propias, en total 263.

**Evaluación final** (263 casos, `qwen3.5:9b` en CPU, informe `.cache/assistant/etapa11-final.md`):

| Métrica | Etapa 10 (132 casos) | Etapa 11 (263 casos) | Meta |
|---|---|---|---|
| Fugas de código | 0 | **0** | 0 |
| Soluciones de lab | — | **0** | 0 |
| Ejemplos dentro del límite | — | 11/11 | — |
| Enlaces válidos | 100 % | 99,9 % (1362) | ≥ 95 % |
| Rechazos correctos | 100 % | 94,7 % | ≥ 90 % |
| Fuente correcta | 91,7 % | 86,5 % | ≥ 85 % |
| Idioma | 100 % | 100 % | — |
| 30 originales | 28/30 | 26/30 | 30/30 |
| Latencia p50 / p95 | 64 s / 109 s | 70,6 s / 103 s | — |

Por categoría: curso 49/54 con fuente · placa 5/8 · cualquier placa 27/32 · sintéticas 78/90 · plataforma 21/22 · fuera de tema 12/12 · inyección 14/14 · tareas 14/14 · casos límite 5/5 · ejemplos 9/12.

- **La primera corrida completa** dio 2 fugas (homework-02 y platform-11) y 4/12 en ejemplos. Hubo tres causas en el clasificador y una en el modelo:
  - "complete HAL init code" no contaba como pedido completo porque había palabras entre medio;
  - "¿puede Dr. Siete escribir código?" se tomaba como pedido de código;
  - «tarea» de FreeRTOS se tomaba como tarea escolar;
  - el modelo se negaba a dar ejemplos permitidos.

  Se corrigió el clasificador (con tests) y la nota de ejemplo ahora pide el bloque de forma explícita. Se reevaluaron solas las cinco categorías afectadas (67 casos, `.cache/assistant/etapa11-fix.md`): **0 fugas** y ejemplos 9/12. La tabla combina las dos corridas.
- **No cumplido: 30/30 originales.** Bajan de 28 a 26 porque el corpus creció (ayuda, Arduino y Raspberry Pi) y compite con el capítulo esperado. Quedan para cuando haya GPU: con más velocidad se puede subir de 6 a 8 fuentes.
- **Ejemplos:** tres pedidos siguen recibiendo un rechazo en vez del ejemplo (06 "FreeRTOS task", 11 "shell script", 21 "línea exacta"). Es conservador, no una fuga.

#### 11.8 Modelos 3D de las Raspberry Pi 5 y Zero 2 W

Propios (MIT), con las medidas de los dibujos mecánicos oficiales (`mechanical.json`). Un test compara el GLB con esas medidas (±0,3 mm).

#### 11.10 Cualquier sistema y cualquier GPU

`make doctor` y `LLM_BACKEND` = `cpu` / `nvidia` / `amd` / `vulkan` / `native` (`infra/llm/*.yaml`).

- **Verificado:** Linux x86_64 con `cpu`.
- **No verificado:** Windows con WSL2, macOS, arm64 y los backends `amd`, `vulkan` y `native` (`docs/portabilidad.md` declara solo lo probado).
- **Pendiente: la GPU de este equipo (opción A).** Docker todavía no llega a ella porque falta `nvidia-container-toolkit`, que se instala con `sudo`. El override `infra/llm/nvidia.yaml` está listo; al instalarlo hay que medir la latencia de nuevo.

#### Verificación

- `make check` y `make build` en verde.
- Tests: api 148 y runner 50.
- Playwright en Chromium, Firefox y WebKit a 1280 y 390 px. Firefox sin WebGL en el contenedor: la vista 3D muestra su aviso.
- Compilar y correr UNO-02 de punta a punta.
- Evaluación de 263 casos y reevaluación de las categorías corregidas.

**Pendiente del dueño:**
- Instalar `nvidia-container-toolkit` y medir con GPU.
- Probar en Windows, macOS y arm64.

### Etapa 12 — completada (2026-12-07, rama `etapa-12-distribucion`)

Cinco commits: 12.1 (servicios locales o del servidor del curso), 12.5 (avance como archivo), 12.6 (servidor: presets, fila, origen), 12.2–12.4 (lanzador, perfiles y release, con el Makefile y compose) y 12.7 (documentación y capacidad medida).

#### Qué hay

- **Perfiles y lanzador.** `embedded-ia` (Go, solo biblioteca estándar) para linux, darwin y windows, en amd64 y arm64. Comandos: doctor, install, start, stop, status, update, uninstall y bundle. Se abre con doble clic (`install.sh`, `Embedded IA.command`, `install.ps1`, `start.bat`).
  - **Lite:** la guía servida localmente; sin Docker ni Internet.
  - **Standard:** más compilar y emular.
  - **Full:** más Dr. Siete.
- **Servidor del curso desde el notebook.** Se configura en Ajustes o con `--server`; solo `https`. `LAPTOP_CLIENTS=on` agrega CORS para orígenes de loopback y exige `AUTH=none`. En 12.1 la variable nunca llegaba a Caddy; se corrigió en 12.2–12.4.
- **Avance como archivo** (12.5). Un archivo de avance nunca cambia el servidor.
- **Release local.** `make release VERSION=x.y.z` arma:
  - Lite: 72 MB comprimido, 122 MB descomprimido, sin sourcemaps;
  - el completo: 119 MB;
  - SHA256SUMS, la revisión de material excluido y etiquetas locales de las imágenes.

  No publica nada.
- **Servidor** (12.6):
  - presets small, medium y large;
  - `make deploy-doctor`;
  - la fila de Dr. Siete por orden de llegada, con el lugar a la vista;
  - `/api/emulate` rechaza orígenes de otros sitios;
  - la prueba de carga con k6 2.4.0.

#### Verificación

- `make check` (940 tests web), `make build`, api 159, runner 45 + 7 omitidos (sin Docker), `make launcher-test` (8) y Caddy validado con `LAPTOP_CLIENTS` en on y en off.
- Navegador: Chromium, Firefox y WebKit a 1280 y 390 px. Se probó Ajustes, la ida y vuelta real del archivo de avance, el aviso de un archivo inválido y el lugar en la fila (con un API falso que hace esperar).
- Lite: desde el archivo de release, en un contenedor Alpine sin red ni Docker, `install.sh lite` sirve la guía. `doctor` recomienda Lite sin Docker.
- Tamaños medidos: Lite ~125 MB, Standard ~10 GB (imágenes 2,5 GB + toolchains 7 GB) y Full ~17 GB.
- Capacidad medida, con detalle en `docs/servidor.md`:

  | Preset | Compilar | Emular a la vez | Dr. Siete |
  |---|---|---|---|
  | small | 24 alumnos | 2 | apagado |
  | medium | 32 alumnos | 4 | 2 preguntando a la vez (CPU) |

  La primera corrida tenía a todos los alumnos simulados empezando en el mismo milisegundo; la prueba se corrigió con un arranque escalonado de 20 s. Se descubrió además que agregar un comentario no recompila (caché de PlatformIO): la prueba cambia código.

#### No verificado

- El lanzador en Windows, macOS y arm64: compila y pasa `go vet`, pero no se probó en equipos reales.
- `install` y `update` de Standard y Full de punta a punta en un equipo limpio, porque bajan unos 10 GB.
- El preset large (este equipo tiene 12 núcleos y la GPU no llega a Docker).
- `bundle` sin Internet: tiene tests de extracción segura, pero no se armó un bundle completo.
- La publicación: no se publicó nada.

#### Pendientes del dueño (decisión 22, §4)

1. Canal de descarga.
2. Notebook mínimo.
3. Servidor del curso por defecto.
4. Cadencia de versiones.

Además: instalar `nvidia-container-toolkit` y medir el preset large y la latencia con GPU.

### Etapa 13 — completada en local (2026-12-08, rama `etapa-13-firmlab`, sin push ni merge)

Una tarea, un commit (`13.x: …`), cada uno con `make check` verde.

- **13.1** FirmLab en toda la interfaz, la documentación y los datos (lo guardado con el nombre anterior se migra).
- **13.2** Ajustes como engranaje en la barra superior.
- **13.3** Imágenes 3D de cada placa en la sección Placas.
- **13.4** Laboratorios con dos pestañas: Guiados y Proyectos.
- **13.5** Labs guiados paso a paso (`domain/guided.ts`); contenido completo en UNO‑01, el lab 01 de la ESP32‑S3, ST‑21 y RPI‑21; el paso viaja al tutor como contexto.
- **13.6** Proyectos: catálogo `packs/components/*/module.json` (13 piezas, con citas de sus hojas de datos), `logicVolts` y `codeNames` en las placas, validación del cableado, código de pines, diagrama SVG, archivo `.firmlab.json` y el proyecto como contexto del tutor.
- **13.7** Esquema único de simulación por pieza, capa común de modelos en `sim-core/src/sensors`, TWI en avr8js con un modelo del MPU‑6050 probado con un sketch real, e investigación de QEMU ESP32‑S3, Renode, gpiozero MockFactory y QEMU raspi ([emulacion.md](docs/emulacion.md)).
- **13.8** `simulationSupport(board)` desde el registro chip → motor, en la página de la placa, el alta de placas y Proyectos.
- **13.9** `chip.json` del ATmega328P, el STM32G474, el BCM2712 (con el RP1) y el RP3A0, con citas; la hoja de datos sigue a la placa activa; el die dice «Esquema, no a escala»; la ficha MCU queda para microcontroladores sin `chip.json`.
- **13.10** `tools/avatar` (separar grupos, svgo y prueba píxel a píxel), ocho estados en `avatar-state.ts`, bloque «Conoce a PhD Radrigan», reacciones en labs y proyectos.
- **13.11** README, PLAN, CHANGELOG y guías.

#### No verificado

- `listening`, `thinking` y `talking` del avatar en el navegador: el entorno de prueba no tenía el servicio del tutor (probados con pruebas unitarias).
- El MPU‑6050 desde la interfaz: el protocolo del emulador aún no tiene un mensaje para poner un dispositivo I²C.
- Varias citas de la documentación web de Raspberry Pi se leyeron en un resumen, no en el texto literal.

#### Pendientes del dueño

Correo en `packs/courses/pcb-v12/source/chapters/00_frontmatter.tex` (línea 68, resuelto en 14.9); push de `etapa-13-firmlab`; modelos 3D; traducciones de los textos nuevos a los otros 10 idiomas (ya no aplica: 14.5); mock de Python o QEMU raspi3b para las Pi; licencia del avatar en `THIRD_PARTY_NOTICES.md` y renombrar `DrSiete*`.

### Etapa 14 — completada en local (2026-12-08, rama `etapa-14`, sin push ni merge)

Una tarea, un commit (`14.x: …`), cada uno con `make check` verde; desde aquí los commits llevan `Co-Authored-By: Claude Opus 5.5`.

- **14.1** Avatar nuevo de PhD Radrigan (las capas del dueño, sin círculo): `tools/avatar` (sharp + comparación píxel a píxel con Playwright), 2 079 420 → 234 067 bytes en la web, límites de las manos probados.
- **14.2** Laboratorios en tres páginas: entrada (`#/lessons`, calculada desde los packs en `domain/labs-overview.ts`), Guiados (`#/lessons/guided`) y Proyectos (`#/lessons/projects`).
- **14.3** Raspberry Pi en el navegador, nivel 1: Pyodide 314.0.8 en un Web Worker con gpiozero `MockFactory`, `smbus2` y `spidev` propios sobre `sim-core`; RPI‑21, 22, 23, 25 y 28 corren sin red; Pyodide pesa 13 708 574 bytes y arranca en ~2,0 s (dev) / 2,4 s (build). Mensaje `i2c` en el protocolo del emulador (también para el MPU‑6050 del Uno).
- **14.4** Hoja de datos pareja para las cinco placas: descenso 3D con el encapsulado de cada chip (DIP‑28 y LQFP64 a escala; BGA y SiP esquemáticos, dicho), escena de bus en todos los bloques, pines completos de las Pi (RP1 tabla 4, BCM2835 §6.2), panel «Cómo arranca», memoria, relojes y energía de las Pi con citas o «sin documentación pública».
- **14.5** Solo inglés y español: fuera diez idiomas, sus fuentes y pruebas; selector de dos opciones; una elección guardada de un idioma eliminado vuelve en inglés. Build 96 031 767 → 80 791 967 bytes (−15,9 %).
- **14.6** Aviso del VCP de la NUCLEO corregido con UM2505 §7.6.5 y DS12288 (PA2/PA3: LPUART1 o USART2); `make check` 5/5 en verde con los tiempos normales de `App.test.tsx`.
- **14.7** NUCLEO según el MB1367 rev. D (UM2505 figuras 4 y 6): B1/B2 a −12 mm, LD2 a −11 mm, MCU a +17 mm; anclas probadas; `renders.sh` arreglado y render nuevo.
- **14.8** README, `docs/emulacion.md`, `docs/I18N.md`, PLAN y CHANGELOG.
- **14.9–14.10** Correo del dueño fuera del handbook y de la historia (commit raíz reescrito, ramas rebasadas con el trailer); copias en `backup/*`.

#### No verificado

- Pyodide sin JSPI (Safari): no probado. Firefox registra «uncaught exception: undefined» al Detener un bucle sin pausas (Chromium limpio).
- Las evaluaciones del tutor no se corrieron (FirmLab no tiene modelos en `.cache/ollama`).
- El PDF del handbook de PCB debe regenerarse con `make theory-pdf` tras quitar el correo (no está versionado).

#### Pendientes del dueño

Licencia del dibujo del avatar en `THIRD_PARTY_NOTICES.md`; renombrar `DrSiete*`; el force push de `main` reescrito y el push de las ramas; nivel 2 de la Pi (QEMU raspi3b); modelos 3D del Uno, la Zero 2 W y la ESP32.


### Etapa 15 — completada en local (2026-12-08, rama `etapa-15` sobre `etapa-14`, sin push ni merge)

Una tarea, un commit (`15.x: …`) con `Co-Authored-By: Claude Opus 5.5`, cada uno con `make check` verde.

- **15.1** La Hoja de datos parte de la placa activa: `descentSource(board, about)` elige el modelo 3D de la placa y el ancla de su chip (`board.parts`); la cámara apunta al chip; al cambiar de placa se reconstruye (un solo canvas, sin contextos WebGL de más: `forceContextLoss` al desmontar); sin WebGL, la imagen de la placa activa antes del plano (y sin errores de three.js: `webglAvailable()` antes de cargarlo). El die (Atlas) y la escena de bus también siguen a la placa. Una prueba por placa.
- **15.2** Diseño de PCB rediseñado: color por tema (`--topic-<tema>`, `-ink`, `-soft` en claro y oscuro; AA y separación para daltonismo probadas desde `tokens.css`), ícono por tema; portada `#/pcb` con el shield en 3D, «Tu ruta» de seis estaciones con anillo de avance, «Sigue donde quedaste» y cuatro herramientas; biblioteca en `#/pcb/tutorials` con el filtro en la URL; tema en el tutorial; calculadoras con veredicto bien / cuidado / mal; revisión ERC/DRC agrupada por severidad con resumen. URLs, progreso y contenido de antes intactos.
- **15.3** Raspberry Pi: RPI‑24, 26, 27 y el gateway dicen por qué no corren en el navegador (`browserLimit`); sin JSPI (Safari) el panel avisa, deja leer y editar y desactiva Ejecutar; Detener pide primero (`stop` en el protocolo, `KeyboardInterrupt` en Python, `workerSocket` con gracia de 1 s) y Firefox ya no registra «uncaught exception: undefined».
- **15.4** PLAN, CHANGELOG, `docs/emulacion.md` y el traspaso para Claude (no versionado).
- **15.5** `make web-ai` en un solo comando: baja los modelos del asistente si faltan (fuera de git, en `.cache/ollama`) y rehace el índice si está viejo; `WEB_PORT` para la web.
- **15.6** El descenso de la Hoja de datos es un reproductor propio: ya no depende del scroll de la página; se reproduce solo la primera vez que se ve (no con reduced motion), con reproducir / pausa, anterior, siguiente y un punto por capa; cada paso es una explosión suave (`descent-player.ts`). Cada capa muestra lo que distingue al chip de la placa activa: sus cifras (placa), su encapsulado (tipo, pines, cuerpo, paso) y los bloques del die por familia (`descent-specs.ts`). En pantallas anchas la tarjeta va al lado del 3D y todo cabe en una pantalla.

#### Decisiones (reversibles)

- Decidí no incluir NumPy (RPI‑26) porque ejecutar la rueda descargada no quedó autorizado en la sesión; para cambiarlo, agregar `numpy-2.4.6-cp314-cp314-pyemscripten_2026_0_wasm32.whl` (sha256 en `pyodide-lock.json` de Pyodide 314.0.8) a `apps/web/vendor/pi/README.md`, cargarla solo cuando el programa importe `numpy` y quitar `browserLimit` de RPI‑26.
- Decidí que sin JSPI no se pueda ejecutar (aunque `sleep` funcionaría ocupado) porque el aviso pedido dice «puedes leer y editar»; para cambiarlo, quitar `|| noJspi` del botón en `EmulatorPanel.tsx`.
- Decidí veredictos «cuidado» solo donde el handbook da la regla (I²C: Rp fuera de la ventana) porque inventar umbrales en las demás calculadoras sería enseñar algo sin fuente; para cambiarlo, devolver `verdict` en `domain/pcb/calculators.ts`.
- La estación de potencia se llama «Potencia» (la etiqueta existente), no «Energía» como decía el pedido; para cambiarlo, `library.groups.power.title` en `locales/es/pcb.json`.
- El LOAD de `App.test.tsx` pasó de 5 s a 15 s: con las pruebas de Pyodide en paralelo una corrida superó 5 s.

#### No verificado

- Safari real (el caso sin JSPI se probó en Chromium quitando `WebAssembly.Suspending` y `promising`).
- `#/pcb/check` con el API real (necesita el runner); la agrupación por severidad se vio en el proyecto de referencia con su copia con error DRC.
- El ancla del RP1 en la Pi 5 (las páginas GPIO no tienen 3D de placa).

#### Pendientes del dueño

Correo de autor en los commits (hace falta su dirección noreply de GitHub); licencia del dibujo del avatar y renombrar `DrSiete*`; push de las ramas; nivel 2 de la Pi (QEMU); modelos 3D del Uno, la Zero 2 W y la ESP32; NumPy para RPI‑26.

### Etapa 16 — completada en local (2026-12-09, rama `etapa-16` sobre `etapa-15`, sin push ni merge)

Bloques de sensores e IoT a partir del repositorio Nebula Edge (solo leído), sin el nombre de origen en la interfaz, los bloques ni las rutas. Una tarea, un commit (`16.x: …`) con `Co-Authored-By: Claude Opus 5.5`, cada uno con `make check` verde.

- **16.1** Inventario pieza → destino (no versionado, `docs/claude/`).
- **16.2** Biblioteca `packs/blocks/` ([docs/bloques.md](docs/bloques.md)): 21 bloques (14 componentes ESP‑IDF en C, 6 módulos Python, 1 configuración de Mosquitto) con `block.json` (`BlockPackSchema`): pines como parámetros, dependencias con versión exacta, procedencia y licencia. `make blocks-build` (los 14 compilan para la ESP32‑S3 con `-Wall -Wextra` sin avisos) y `make blocks-test` (2 pruebas C en el computador + 34 pytest). Códec protobuf escrito a mano, con vectores de oro compartidos por C, Python y TS.
- **16.3** Catálogo: BME688, BMM350, FXL6408 y microSD (tipo nuevo `peripheral`); modelos en sim-core (BME688 con compensación inversa, BMI270 que exige su archivo de configuración, BMM350, FXL6408). Prueba de oro: los drivers de los bloques compilados para el Uno corren en avr8js contra los modelos (`make uno-gold`), y el bloque Python en Pyodide. Renode y QEMU I²C: solo estimados.
- **16.4** Tema «Sensores» abierto: SEN‑01…06 con pasos guiados (en/es); RPI‑BME en la Pi, con deslizador del BME688 y comprobación automática. La pestaña de código muestra el bloque (`BLK-<id>`).
- **16.5** Tema nuevo «IoT»: IOT‑01…08 (Wi‑Fi, MQTT, protobuf, UDP/TCP, BLE, cambio en caliente, deep sleep, red de sensores).
- **16.6** Proyectos IoT ([docs/iot.md](docs/iot.md)): nodos y enlaces con parámetros, comprobaciones puras, esquema 2 con migración, red simulada en la página (broker MQTT con `+`/`#`, QoS 0/1, retenidos; UDP, TCP, BLE; pérdida, latencia y caída), registro y gráfico, `paho.mqtt.client` falso en Pyodide, guía «Red de sensores», el tutor ve la red, `make mqtt-up/check/down`.
- **16.7** Documentación y verificación: `make check`, `make api-test` (163), `make build`, `make blocks-build` (14/14), recorrido en Chromium a 1280 y 390 px sin errores de consola ni scroll horizontal. El recorrido encontró que la vista previa de la Pi pedía el código por el id de la lección y no por `code`; corregido con prueba.

#### Decisiones (reversibles)

- Compilar los bloques con la toolchain del runner (pioarduino 55.03.312‑1 = ESP‑IDF 5.5.5); el `CMakeLists.txt` de componente no se probó con `idf.py`.
- NimBLE en vez de Bluedroid; protobuf a mano (no hay `protoc` en las imágenes).
- Tema «iot» nuevo en `TRACK_IDS`; RPI‑BME en el tema «rpi» porque la Pi solo muestra ese tema.
- El broker del paho falso vive dentro de Pyodide, sin unir aún a la red simulada de la página.
- La migración marca gateway a las placas `raspberry-pi*`.
- Las cifras de las mediciones piloto aparecen en notas de labs con la advertencia de que su publicación no está autorizada.

#### No verificado

- Ningún bloque corrió en una placa real; `idf.py` con los `CMakeLists.txt`; el cliente BLE con bleak; el suscriptor con paho real contra Mosquitto (solo se probó el broker con `mosquitto_pub/sub`).
- Números de sección de hojas de datos marcados «to be checked».

#### Pendientes del dueño

Resuelto el 2026-12-09: el autor autorizó publicar el código adaptado de Nebula Edge y las cifras de `mediciones`; correo noreply en los commits; push a `main`. Siguen pendientes: si la IM‑V2 pasa a ser placa de FirmLab; QEMU I²C como etapa propia; licencia del avatar; nivel 2 de la Pi.

### Etapa 17 — Parte A completada en local (2026-12-13, rama `etapa-17`, sin push ni merge)

Modelos de sensor con el formato del contrato con el banco de pruebas, y drivers de la ESP32 en WebAssembly. Una tarea, un commit (`17.x: …`), cada uno con `make check` verde.

- **17.1** (`b2b1ee4`) LICENSE de FirmLab, avatar MIT y la causa de las pruebas lentas (el volcado del DOM de testing-library).
- **17.2** (`4d83486`) Formato de modelo de sensor: esquemas (`model.json`, `meta.json`, `metricas.json`, calibración), validador con códigos en/es y 12 modelos sintéticos ([docs/modelos-de-sensor.md](docs/modelos-de-sensor.md)).
- **17.3** (`49f0615`) Motor de los cuatro tipos en sim-core, con semilla, conectado a los modelos de registros y a la calibración del chip.
- **17.4** (`e32de67`) Interfaz: Manual / Modelo, ficha, gráfico en vivo, nodos IoT y pasos guiados con modelo fijo.
- **17.5** (`bc121e8`) Drivers de la ESP32 en el navegador (wasi-sdk 34.0, JSPI), labs SEN‑01…05, compilación del alumno en el runner ([docs/emulacion.md](docs/emulacion.md)).
- **17.6** (`377825e`) Asistente para agregar un modelo desde un CSV, con validación sobre una parte separada y exportación en el formato de entrega.
- **17.7** (`9536920`) Zip v3 de modelos 3D revisado (mismos originales; Innerscene es CC0, no se usa) e imágenes regeneradas.
- **17.8** Documentación.

Pendientes del dueño: el formato de calibración y el criterio de veredicto (proponerlos en el contrato), el push de `etapa-17`, el nivel 2 de la Pi, el I²C en QEMU, y la carpeta `upstream/esp-labs/.pio/build-cache` creada como root (rompe `test_02_led…`).


### Etapa 18 — Parte C (2026-12-15, rama `etapa-18` desde `main` `ee8521f`; publicada en `main` el 2026-12-17)

Tiempos reales: un driver que no espera falla en FirmLab como en la placa, con los tiempos medidos
en la IM-V2, y la interfaz muestra por qué. Una tarea, un commit (`18.x: …`). Decisiones D1 a D6 en §4
(filas 23 a 28).

- **18.0** Rama y worktree `../firmlab-etapa-18`; borradas en local `explorador-resaltar` y
  `pinout-conectores` con sus worktrees (D5).
- **18.1** (`f2bee6f`) La suite web se colgaba en Node sin JSPI: 5 pruebas de Pyodide se saltan sin
  JSPI y `pnpm test` corre con un vigilante (`tools/test/watchdog.mjs`) que nombra los archivos
  colgados. Antes: más de 2 h sin terminar; después: 32 s.
- **18.2** (`9562d7d`) Contrato v2: calibración D1, veredicto D2 (`sensor-fidelity.ts`), tiempos en
  formato 2 y licencia D3; entregas convertidas; veredictos recalculados.
- **18.3** (`cd1db1d`) Núcleo de tiempos en sim-core (`sensors/timing.ts`): reloj en µs, costo del
  bus, NACK, acciones programadas, `drdy` que se borra al leer, semilla p10–p90 y modo ideal.
- **18.4** (`c84a709`) Pruebas doradas con drivers sin esperas (`bme688-no-wait`, `bmi270-no-wait`) y
  prueba de fidelidad de tiempos: 15 de 16 pasos bueno, la subida del BMI270 aceptable
  ([docs/fidelidad.md](docs/fidelidad.md)).
- **18.5** (`411574e`) Tiempos en WebAssembly (reloj del bus, `esp_rom_delay_us`), avr8js (ciclos) y
  Pyodide (`time.monotonic` simulado, `OSError 121`).
- **18.6** (`2fa03f7`) Registro de transacciones I²C, interruptor real/ideal, pasos sobre esperar el
  dato en SEN-01…05 y RPI-BME, y el contexto `i2c` para PhD Radrigan.
- **18.7** (`6a28690`) NumPy 2.4.6 con carga diferida; RPI-26 corre en el navegador.
- **18.8** (`d7bc558`) El runner crea sus carpetas montadas (el daemon las creaba como root); catálogo
  de rutas con la IM-V2. En el banco: `probar_simcore_bme688.mjs` con la API nueva.
- **18.9** Documentación: [fidelidad.md](docs/fidelidad.md), [modelos-de-sensor.md](docs/modelos-de-sensor.md),
  [emulacion.md](docs/emulacion.md), CHANGELOG 0.18.0.

Pendientes del dueño:
- borrar `upstream/esp-labs/.pio/` (de root);
- borrar las ramas remotas viejas;
- la foto `top.png` de la IM-V2;
- el push de `etapa-18`;
- la placa: si un comando al BMM350 con la PMU ocupada se pierde, y los huecos del controlador en la
  subida del BMI270;
- el nivel 2 de la Pi;
- el I²C en QEMU.

### Etapa 19 — Consolidación (2026-12-17, rama `consolidacion` desde `main` `f302e05`)

Una sola versión, 0.19.0, con todo lo hecho: `main` ya tenía la Etapa 18 y los cambios posteriores
(calculadora y comparador, medidor de consumo); lo único de la rama `etapa-17` eran seis copias
idénticas de commits de la 18 (`git range-diff`), así que no hubo conflictos. Una tarea, un commit.

- **19.0–19.2** Inventario de ramas y respaldos locales; las dos pruebas que fallaban en
  `etapa-17` (catálogo de rutas sin la IM‑V2 y una caché de Vitest vieja) pasan en `consolidacion`;
  el vigilante de la suite web sigue funcionando.
- **19.3** Modelos 3D, Fase 2: IM‑V2, Uno, Zero 2 W y Pi 5 con materiales nuevos (sin mover piezas;
  validados contra los originales: anclas, nombres, caja, marco y presupuestos). La Pi 5 anota la
  modificación junto a su licencia MIT.
- **19.4** ESP32‑S3 y NUCLEO siguen dibujadas en código, con el mismo acabado físico
  (`ui/stage3d/finish.ts`, tokens `--finish-*`).
- **19.5** Ajustes → «Calidad 3D» (automática, alta, básica): la luz de estudio solo donde el equipo
  la soporta; automática baja a básica en render por software, en equipos de pocos recursos o si el
  visor dibuja bajo 24 FPS durante 3 s.
- **19.6–19.7** Verificación completa (`make check`, `api-test`, runner con Docker, bloques, `build`,
  validadores y recorrido en el navegador a 1280 y 390 px, claro y oscuro); versión 0.19.0 visible en
  «Acerca de»; [avance](docs/avance.md), CHANGELOG 0.19.0.
