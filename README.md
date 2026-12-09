# FirmLab

**Learn firmware by doing — from blinking an LED to multi-board systems.**

Open-source embedded systems lab: browser-emulated Arduino and STM32 labs, ESP32 and Raspberry Pi guides, interactive 3D boards, multi-board integration projects and a local AI tutor that guides without giving away the answer. Self-hosted, offline-first, classroom-ready.

*Aprende firmware haciendo: desde encender un LED hasta sistemas de varias placas.* Plataforma web open source para las asignaturas de **diseño de PCB** y **programación de microcontroladores**: laboratorios con simulación y emulación multi‑MCU, guías interactivas de KiCad, la teoría de los handbooks del curso y un tutor con LLM local (PhD Radrigan). La interfaz está en inglés y español, los dos únicos idiomas desde la Etapa 14.5 (menú de idioma).

> Antes se llamaba **Embedded IA**. Lo guardado con el nombre anterior (el avance en el navegador, los archivos de avance, las instalaciones y las variables `EMBEDDED_IA_*`) sigue funcionando.

Basada en [ESP32 Labs](https://github.com/agharsallah/esp-labs-web) de Abderrehmen Gharsallah (MIT). El nombre, el subtítulo y la descripción están en un solo lugar: `apps/web/src/config/brand.ts` (y `brand.*` en `apps/web/src/locales/*/common.json`).

> Estado: etapas 0–14 completadas en ramas locales (la 14, en `etapa-14`, sin integrar a `main` ni publicar; la GPU del asistente sigue pendiente de instalar en el equipo de referencia). Galería de placas con la ESP32‑S3 DevKitC‑1, la NUCLEO‑G474RE (labs ST‑21, ST‑22, ST‑25 y ST‑26 emulados), el Arduino Uno R3 (cinco labs emulados en el navegador) y las Raspberry Pi 5 y Zero 2 W (RPI‑21, 22, 23, 25 y 28 en Python en el navegador), cada una con su hoja de datos interactiva y su descenso 3D hasta el chip; alta de placas nuevas sin código desde `#/boards/new` ([kit de placa](docs/board-kit.md)), compilación y emulación real (QEMU y Renode), la teoría de los dos handbooks en `#/theory`, KiCad en `#/pcb`, el tutor PhD Radrigan con citas y el despliegue universitario. Ver [`PLAN.md`](PLAN.md).

## Qué hay dentro

- **Laboratorios:** una entrada que resume qué hay, **Guiados** y **Proyectos**.
- **Laboratorios → Guiados:** cada lab de la placa activa, paso a paso: qué vas a lograr, qué hacer, qué deberías ver, cómo se comprueba (en el Uno, la salida serie del emulador marca el paso solo), pistas de PhD Radrigan una a una y por qué funciona. UNO‑01, el primer lab de la ESP32‑S3, ST‑21, RPI‑21 y RPI‑22 tienen todos los pasos escritos; los demás muestran sus pasos de siempre.
- **Laboratorios → Proyectos:** sistemas de varias placas. Piezas de un catálogo (`packs/components`: pulsador, LED, potenciómetro, BME280, MPU‑6050, HC‑SR04, servo, SSD1306, relé…), enlaces entre placas con sus cables, comprobaciones de cableado (pin que no sirve, pin repetido, direcciones I²C que chocan, 5 V hacia 3,3 V), el código de pines de cada placa, un diagrama SVG, exportar e importar `.firmlab.json` y qué se puede simular. PhD Radrigan ve el proyecto como contexto.
- **Biblioteca de bloques (Etapa 16):** código chico y comentado de sensores e IoT en `packs/blocks` (drivers BME688, BMI270, BMM350 y FXL6408, microSD, NVS, Wi‑Fi, MQTT, UDP, TCP, BLE, protobuf, deep sleep, y sus contrapartes en Python para la Pi); los temas **Sensores** e **IoT** tienen un lab guiado por bloque ([docs/bloques.md](docs/bloques.md)).
- **Proyectos IoT:** un proyecto puede tener una red (nodos sensor, gateway y broker; enlaces MQTT, UDP, TCP y BLE con sus parámetros), comprobada antes de correr y simulada en el navegador con pérdida, latencia y caídas, registro y gráfico; Mosquitto en Docker para las placas reales ([docs/iot.md](docs/iot.md)).
- **Raspberry Pi en el navegador:** Python real (Pyodide) con gpiozero simulado, `smbus2`, `spidev` y `paho.mqtt`; RPI‑21, 22, 23, 25, 28 y RPI‑BME corren sin servidor ni red ([docs/emulacion.md](docs/emulacion.md)).
- **Hoja de datos:** el chip de la placa activa (ESP32‑S3, ATmega328P, STM32G474, BCM2712 con el RP1, RP3A0), igual de completa en las cinco: descenso 3D hasta el encapsulado y el die, pines, cómo arranca, bloques con su escena de bus, memoria, relojes y energía; cada dato citado de su documento oficial o marcado «sin documentación pública».
- **Qué se simula:** la matriz por placa y por pieza está en [docs/emulacion.md](docs/emulacion.md#matriz-de-simulación-por-placa-y-sensor-etapa-137), y cada placa dice dónde corre (en el navegador, en el runner o en ninguno) en su página, en el alta de placas y en Proyectos.

## Para alumnos y docentes

- **Instalarla en tu computador** (Windows, macOS o Linux; Lite sin Docker): [docs/install-students.md](docs/install-students.md) · [en español](docs/instalar-alumnos.md).
- **Montar el servidor del curso** y dimensionarlo: [docs/despliegue.md](docs/despliegue.md) y [docs/servidor.md](docs/servidor.md).
- Cambios por versión: [CHANGELOG.md](CHANGELOG.md) · [CHANGELOG.es.md](CHANGELOG.es.md).

Lo que sigue es para quien desarrolla la plataforma.

## Requisitos
- Linux x86_64 (verificado), o Windows con WSL2, macOS o Linux arm64 (sin verificar: [portabilidad](docs/portabilidad.md)). `make doctor` dice qué tiene el equipo y qué falta.
- Docker con el plugin `compose` (`docker compose version`).
- `make`.
- Unos 7 GB de disco para las dependencias descargadas (`.cache/`), más unos 5 GB de la imagen de KiCad 10 para el API.

## Puesta en marcha

```sh
make bootstrap        # una vez, con Internet: imágenes, dependencias y toolchains (~3 min)
make web              # guía en http://localhost:5180 y API de KiCad en 127.0.0.1:8000
```

Después de `make bootstrap` todo funciona **sin Internet**.

| Comando | Qué hace |
|---|---|
| `make doctor` | qué tiene este equipo, qué va a funcionar y qué falta, y el `LLM_BACKEND` que usará el asistente |
| `make check` | typecheck + lint + tests de la web |
| `make build` | build estático de la web en `apps/web/dist` |
| `make fw LAB=02-led` | compila un lab de `upstream/esp-labs` |
| `make host-tests` | tests C++ de los labs, sin placa |
| `make spike-qemu LAB=02-led` | ejecuta un lab compilado en QEMU ESP32‑S3 |
| `make spike-renode` | ejecuta el firmware de prueba del STM32G474 en Renode |
| `make runner` | solo el runner (compila el código del alumno y lo emula en QEMU/Renode) en 127.0.0.1:8001; `make web` también lo levanta |
| `make runner-test` | tests del runner; con `RUNNER_DOCKER_TESTS=1` compila y emula de verdad |
| `make stm32 LAB=ST-26` | compila un lab ST‑2x del handbook con la HAL de ST para la NUCLEO‑G474RE |
| `make uno LAB=UNO-01` / `make uno-fixtures` | compila un lab del Arduino Uno / regenera los `.hex` con que se prueba el emulador del navegador |
| `make web-ai` | como `make web`, más el asistente del curso (LLM local en Ollama, sin Internet) ([guía](docs/asistente.md)); en GPU con `LLM_BACKEND=nvidia\|amd\|vulkan\|native` (se detecta solo) |
| `make assistant-models` / `make assistant-index` | baja los modelos del asistente (una vez) / arma su índice sobre los handbooks y el código de los labs |
| `make assistant-eval` | 30 preguntas del curso respondidas con cita, en un contenedor sin Internet |
| `make assistant-eval-extended` | la evaluación ampliada de PhD Radrigan (132 casos; con `EVAL_ARGS="--set all"`, 263: curso, pedidos de código y de ejemplos, plataforma, fuera de tema, inyección de prompt, placas y preguntas sintéticas de los handbooks), con fugas de código, soluciones de lab, enlaces, rechazos y fuentes |
| `make release VERSION=x.y.z` | los archivos de una versión en `dist/release` (Lite y completo, con el lanzador para 6 sistemas); local, no publica nada |
| `make launcher-test` | tests del lanzador `firmlab` (Go) |
| `make deploy-doctor` | si el servidor alcanza para el preset elegido (`DEPLOY_PRESET`: small, medium, large) |
| `make deploy-config` / `make deploy-up` / `make deploy-check` | la guía en un servidor: Caddy con TLS, login institucional opcional y el asistente si se quiere ([guía](docs/despliegue.md)) |
| `make backup` / `make restore FILE=…` | respalda lo que vive solo en el servidor (configuración, certificados, índice del asistente) |
| `make theory` | regenera la teoría desde el LaTeX (pandoc y TeX Live en Docker) |
| `make theory-pdf` | compila el PDF público de los handbooks para la vista Libro del lector (`latexmk` en Docker, sin las figuras excluidas) |
| `make api` | solo el API (KiCad 10: ERC/DRC y búsqueda de piezas) en 127.0.0.1:8000 |
| `make api-test` | tests del API contra KiCad real |
| `make kicad-ref` | regenera los proyectos KiCad de referencia, sus vistas y los estados de los tutoriales |
| `make tutorial-videos` | arma los videos de los tutoriales de KiCad desde la salida real de `kicad-cli` (MP4, WebM y subtítulos en/es) ([guía](docs/kicad.md)) |

## Estructura

| Carpeta | Contenido |
|---|---|
| `apps/web/` | La guía web (React + Vite), copia de trabajo de esp-labs-web |
| `apps/api/` | API en Python (FastAPI) que corre KiCad 10: revisión ERC/DRC y búsqueda de piezas ([guía](docs/kicad.md)); también el asistente del curso ([guía](docs/asistente.md)) |
| `apps/runner/` | Runner (FastAPI): compila el código del alumno y lo emula, cada trabajo en un contenedor desechable ([guía](docs/emulacion.md)) |
| `upstream/` | Copias fijadas de los repos base ([`UPSTREAM.md`](upstream/UPSTREAM.md)) |
| `packages/pack-schema/` | Esquemas de los packs (zod) y su JSON Schema |
| `packages/sim-core/` | Contrato `SimAdapter`: simulación conductual y protocolo WebSocket hacia los emuladores |
| `packages/content-tools/` | Conversión de los handbooks LaTeX a la teoría de la web (`make theory`, [guía](docs/teoria.md)) |
| `packs/boards/`, `packs/mcus/` | Una placa o un microcontrolador por carpeta (`board.json`; `mcu.json` y `chip.json`); `packs/boards/_template` es el kit de ejemplo. Las placas agregadas desde la web viven en `.cache/boards/` |
| `packs/courses/` | Fuentes LaTeX de los handbooks de firmware (v9) y de PCB (v12), su teoría generada, `map.json` (teoría ↔ práctica) y los proyectos KiCad de referencia |
| `packs/components/` | Piezas curadas con los datos de su datasheet, para cuando KiCad no las trae (`component.json`) |
| `packs/blocks/` | La biblioteca de bloques de sensores e IoT: un componente ESP‑IDF o un módulo Python por carpeta, con su `block.json` ([guía](docs/bloques.md)) |
| `packs/emulators/` | Emuladores: el parche `qemu-esp32s3-edu`, la plataforma Renode del STM32G474 y el puente de cada uno hacia la web |
| `packs/firmware/` | Proyectos de firmware propios: el proyecto tipo CubeMX de la NUCLEO‑G474RE donde entran los labs ST‑2x |
| `infra/` | `compose.yaml` e imágenes Docker fijadas |
| `tools/` | El lanzador `firmlab` (`tools/launcher`, Go), el release (`release.sh`), la prueba de carga (`loadtest`), el despliegue (`deploy`) y utilidades de verificación |
| `docs/` | Informes técnicos y guías ([spike de emulación](docs/spikes/etapa-1-emulacion.md), [kit de placa](docs/board-kit.md), [cómo agregar una placa](docs/agregar-una-placa.md), [la teoría](docs/teoria.md), [KiCad](docs/kicad.md), [emulación](docs/emulacion.md), [asistente](docs/asistente.md), [despliegue](docs/despliegue.md), [servidor del curso](docs/servidor.md), [instalar para alumnos](docs/instalar-alumnos.md), [guía para docentes](docs/docentes.md), [bloques](docs/bloques.md), [proyectos IoT](docs/iot.md)) |
| `source/` | Insumos originales; no se versiona |

Más contexto: [`PLAN.md`](PLAN.md) (arquitectura y etapas), [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) (licencias).

## Licencia

MIT para el código y el contenido propios ([`LICENSE`](LICENSE)), incluidos los handbooks del curso. El avatar de PhD Radrigan, el tutor del curso, es una ilustración del autor del curso (pendiente su confirmación para publicarlo bajo MIT; ver [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)). El material de terceros conserva su licencia y se excluye si no es redistribuible.
