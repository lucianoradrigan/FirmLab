# Arquitectura de FirmLab

Cómo está armado FirmLab y por qué. Lo que cambia de una versión a otra está en
[`CHANGELOG.es.md`](../CHANGELOG.es.md); el estado de cada área, en [`avance.md`](avance.md).

---

## 1. De dónde viene

FirmLab nace de dos proyectos MIT de Abderrehmen Gharsallah, **ESP32 Labs**, que son dos mitades de
un mismo curso:

- **`esp-labs`:** el firmware real, con 32 labs de PlatformIO y Arduino para la ESP32‑S3, un kit de
  librerías, apps compañeras y pruebas de host en C++;
- **`esp-labs-web`:** la guía web (React 19, Vite 8 y three.js) con **simuladores conductuales**: la
  lógica de cada firmware está reescrita en TypeScript. No ejecuta binarios.

`esp-labs` está copiado, fijado a un commit, en `upstream/esp-labs/` (`upstream/UPSTREAM.md` dice cuál): el
runner lo compila y la web lo lee. La web de FirmLab (`apps/web`) parte de `esp-labs-web` en el commit
[`8661f1b`](https://github.com/agharsallah/esp-labs-web/tree/8661f1b2d493423913e2571a4cc76fa282cf8c65); su copia fijada se quitó en la 0.21.0 porque
nada la usaba (para comparar con upstream, se descarga ese commit). A eso se suman:

- los dos handbooks del curso: **firmware**, para Raspberry Pi 5 (Linux), ESP32‑S3 (ESP‑IDF) y
  STM32G474RE (HAL de ST), y **diseño de PCB** con KiCad 10;
- un backend con FastAPI;
- placas, piezas y lecciones como datos.

## 2. Principios

1. **No romper el núcleo heredado.** Se extrae y se invierte dependencias con las pruebas en verde.
2. **Todo lo que es dato es dato.** Placas, MCU, piezas, lecciones, capítulos, bloques y guías de KiCad
   son *packs* validados con zod y JSON Schema (`packages/pack-schema`).
3. **Autocontenido.**
   - Un solo repositorio; el código de terceros se **copia** en `upstream/` (nada de submódulos).
   - Un solo `docker compose`, con todas las imágenes construidas desde `infra/docker/` con versiones fijadas.
   - Toolchains, emuladores, librerías de KiCad y modelos de lenguaje se descargan una vez
     (`make bootstrap`); después, todo funciona **sin Internet**.
   - Ninguna función depende de un servicio externo. Los externos (SnapEDA, distribuidores) son enlaces.
4. **Primero el frontend estático.** Lo que funciona sin servidor sigue funcionando sin servidor: la
   web es un bundle estático con rutas por hash, que corre en cualquier servidor estático y en
   cualquier subcarpeta.
5. **Agregar una placa es agregar un pack**, sin tocar el código del núcleo
   ([`agregar-una-placa.md`](agregar-una-placa.md), [`board-kit.md`](board-kit.md)).

## 3. Carpetas

```
FirmLab/
├── apps/
│   ├── web/          # la guía (React + Vite); src/platform/: registro de placas, adaptadores, packs
│   ├── api/          # FastAPI: asistente, KiCad, piezas, placas de usuarios, avance
│   └── runner/       # compila y emula en contenedores aislados (sin red)
├── packages/
│   ├── pack-schema/  # tipos y JSON Schema de todos los packs
│   ├── sim-core/     # el contrato de simulación, el bus de pines y serie, sensores y avr8js
│   └── content-tools/# LaTeX → JSON por sección, índice del asistente
├── packs/
│   ├── boards/       # una carpeta por placa (board.json, pines, modelo 3D, imágenes)
│   ├── mcus/         # datos del chip (bloques, memoria, relojes, energía)
│   ├── components/   # piezas: sensores, actuadores; modelos de sensor, tiempos y calibraciones
│   ├── blocks/       # bloques de código insertables (C para ESP‑IDF, Python)
│   ├── firmware/     # labs por placa (Arduino, ESP‑IDF, HAL de ST, Python) y variants.json
│   ├── emulators/    # QEMU y Renode: plataforma, scripts y modelos de periféricos
│   ├── protocols/    # fichas de protocolos
│   ├── courses/      # los handbooks y el mapa teoría ↔ práctica
│   └── routes/       # el catálogo de rutas que puede enlazar el asistente
├── infra/            # compose, imágenes, perfiles de instalación, despliegue
├── tools/            # scripts de mantenimiento (modelos 3D, marca, kit, lanzador, wasm…)
└── upstream/         # copia fijada de esp-labs (MIT), que compila el runner
```

## 4. Simulación y emulación

Cada placa declara en su `board.json` cómo se ejecuta y el estado verificado de cada periférico. El
nivel de una placa (Catálogo, Simulada, Emulada) **se calcula**, nunca se declara.

Todos los motores hablan el mismo contrato (`packages/sim-core/src/types.ts`): cargar, reiniciar,
avanzar, salida y entrada serie, pines y entradas. La interfaz no sabe qué motor tiene detrás, y lo
muestra con una etiqueta («Emulado» o «Simulado»).

| Motor | Dónde corre | Placas | Licencia |
|---|---|---|---|
| Conductual (TypeScript) | navegador | los labs heredados de la ESP32‑S3 | MIT |
| `qemu-esp32s3-edu` (QEMU de Espressif con GPIO, LEDC y RMT observables) | servidor, contenedor sin red | ESP32‑S3 | GPL‑2.0, proceso aparte, con su fuente |
| Renode 1.17.1 con una plataforma propia del STM32G474 | servidor, contenedor sin red | NUCLEO‑G474RE | MIT |
| avr8js 0.21.1 | navegador (Web Worker) | Arduino Uno R3 | MIT |
| WebAssembly (wasi‑sdk) con una capa de ESP‑IDF | navegador | drivers de sensores de la ESP32‑S3 | MIT y Apache‑2.0 |
| Pyodide con gpiozero y smbus2 simulados | navegador | Raspberry Pi 5 y Zero 2 W | MPL‑2.0, BSD |

El servidor expone cada emulación por **WebSocket** (UART, eventos de pines y entradas) con el mismo
contrato que los motores del navegador. El detalle de cada motor, sus límites y la matriz por placa
y sensor está en [`emulacion.md`](emulacion.md); los tiempos reales de los sensores, en
[`fidelidad.md`](fidelidad.md); los modelos de sensor, en [`modelos-de-sensor.md`](modelos-de-sensor.md).
El diseño de los instrumentos (sin construir) está en [`instrumentos.md`](instrumentos.md).

### Un tema, varios frameworks (Etapa 22)

Una lección se escribe en el framework propio de su placa: ESP‑IDF o Arduino‑ESP32 en la ESP32‑S3,
la HAL o STM32duino en la NUCLEO, Arduino en el Uno y Python en la Pi. El framework es un dato:

- **`packs/firmware/variants.json`**: ocho temas (GPIO, ADC y PWM, UART, sensor I²C, SPI, Wi‑Fi y
  MQTT, BLE, sueño profundo) y, en cada uno, la versión del tema en cada framework, con su toolchain,
  placa, archivos, estado (`ok`, `unverified`, `added`, `adapt`, `none`) y emulador. El esquema
  está en `packages/pack-schema/src/variants.ts`. Un bloque puede declarar las suyas (`variants`
  en `block.json`; hoy, el BME688).
- **Labs nuevos:** `packs/firmware/esp32-arduino` (ESPA‑01…05, DevKitC e IM‑V2) y
  `packs/firmware/nucleo-g474re-arduino` (STA‑01…04). El runner los compila como familia
  `framework-labs` (`apps/runner/firmlab_runner/labs.py`, `FRAMEWORK_PACKS`); `make variants` los
  compila todos.
- **Selector** en el encabezado de la lección (`FrameworkSwitch`): aparece solo si el tema existe en
  otro framework de la placa activa. Muestra el estado, el voltaje lógico y el toolchain, y abre la
  variante en el emulador o enlaza a su lección. La elección se recuerda por tema.
- **Proyectos → Código** también elige el framework de cada ESP32‑S3 y de la NUCLEO: el escritor de
  Arduino sirve para el Uno, Arduino‑ESP32 y STM32duino.

La matriz pública, con los riesgos de pines y de voltaje, está en
[`paridad-frameworks.md`](paridad-frameworks.md). Un test comprueba que la tabla coincide con
`variants.json`.

## 5. Diseño de PCB y piezas

- Lecciones a partir de los 16 tutoriales del handbook de PCB, calculadoras con los casos de prueba
  del handbook y listas de comprobación.
- **KiCanvas** (MIT) para ver `.kicad_sch` y `.kicad_pcb`; visor 3D con `kicad-cli pcb export glb`.
- **Revisión de entregas:** un ZIP del proyecto va al contenedor de KiCad 10, que corre
  `kicad-cli sch erc`, `pcb drc` y las exportaciones, y devuelve un informe.
- **Búsqueda de piezas:** las librerías oficiales de KiCad indexadas en local (sin Internet), SnapEDA
  por enlace, y un asistente de seis pasos: buscar, leer la hoja de datos, elegir símbolo y huella,
  auditarlos con la lista del handbook, agregarlos al proyecto (`sym-lib-table` y `fp-lib-table` con
  `${KIPRJMOD}`) y asociar el modelo 3D. Detalle en [`kicad.md`](kicad.md).

### Proyectos: un netlist como fuente de verdad (Etapa 26)

Un proyecto guarda placas, enlaces, piezas con sus pines y opciones, y la posición de cada bloque
en cada vista (`layout`). Desde ahí se deriva el netlist (`domain/schematic/netlist.ts`), que
alimenta:

- el diagrama, el esquemático y sus exportaciones (SVG, PDF A4, `.net`, `.kicad_sch`);
- el 3D;
- la lista de piezas;
- las comprobaciones;
- el código.

`domain/connections/` conecta por bus (pines por defecto de cada placa, CS por dispositivo, UART
cruzado) y arregla los avisos. El esquemático usa símbolos propios y una disposición determinista
(`schematic/layout.ts`), con métricas de calidad como pruebas, y se verifica con
`kicad-cli sch erc` (`make schematic-check`). Los labs (`content/lab-assemblies.ts`)
y Colegio usan el mismo motor. Detalle en [`proyectos.md`](proyectos.md).

## 6. Teoría

El LaTeX de los handbooks es la fuente de verdad. pandoc con filtros Lua lo convierte en JSON por
sección (KaTeX para las fórmulas) y `latexmk` arma el PDF público. `map.json` une capítulos con
labs, tutoriales, placas y piezas. Detalle en [`teoria.md`](teoria.md).

## 7. El tutor (PhD Radrigan)

`/api/assistant/chat` (SSE) habla con Ollama o con un servidor compatible con OpenAI, **apagado por
defecto**. RAG con embeddings locales en SQLite, citas obligatorias y el contexto de la pantalla
(lección, pin, consola, informe de DRC). Las reglas de tutor se aplican en el código (`guard.py`), no
solo en las instrucciones al modelo. Detalle en [`asistente.md`](asistente.md).

## 8. Decisiones del proyecto

| # | Tema | Decisión |
|---|---|---|
| 1 | Base | La guía de `esp-labs-web` más un backend FastAPI, todo autocontenido |
| 2 | Placas | Arquitectura multiplaca: agregar una placa es agregar un pack. Primero las de mejor cobertura de emulación |
| 3 | Emulación | ESP32‑S3 con QEMU de Espressif ampliado; STM32 con Renode (MIT, más familias, corrección automática). Ver el anexo de [`emulacion.md`](emulacion.md) |
| 4 | Piezas | Búsqueda guiada hasta KiCad: librerías oficiales locales, SnapEDA por enlace y el asistente de seis pasos |
| 5 | Licencia | MIT para el código y el contenido propio. El material de terceros conserva su licencia y se excluye si no es redistribuible ([`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md)) |
| 6 | Idioma | La interfaz abre en inglés; el español y los demás se eligen en el menú, y la elección guardada gana |
| 7 | Nombre | FirmLab, en un solo lugar (`apps/web/src/config/brand.ts`), con crédito visible a ESP32 Labs. Lo guardado con el nombre anterior se migra (`lib/legacy-keys.ts`) |
| 8 | Placas de usuarios | Se agregan sin código con un kit desde `#/boards/new` o `POST /api/boards`. En un despliegue decide `BOARDS_EDITORS` (apagado por defecto, o grupos del login OIDC). Una familia de MCU nueva sigue siendo trabajo de desarrollo |
| 9 | Placa activa | Una sola fuente (`platform/board-store`), en el navegador y en `?board=`. Ninguna pantalla muestra datos de otra placa sin decirlo; una regla de ESLint lo impide |
| 10 | Tutor | No entrega soluciones de labs. Permite ejemplos cortos de un concepto (unas 20 líneas, máximo 30, etiquetados y con enlace). El servidor clasifica el pedido (concepto, ejemplo o tarea) y revisa la salida. La placa activa orienta la búsqueda, no la limita. El modelo se elige por evaluación |
| 11 | Lector de teoría | Vista Libro: el PDF público en PDF.js, sin las figuras excluidas (la compilación falla si se lee una). Vista Web: el texto convertido, adonde enlazan el tutor y las referencias. TeX solo en Docker |
| 12 | Videos de KiCad | Se arman con la salida real de `kicad-cli`, sin grabar la interfaz; sin narración, con subtítulos; deterministas; no se versionan (`make tutorial-videos`) |
| 13 | AVR | avr8js en un Web Worker, detrás del mismo protocolo que QEMU y Renode: el servidor solo compila. Solo es `ok` lo que probó un firmware real |
| 14 | STM32 | Renode, con modelos del mismo IP de otras familias y un timer propio para el PWM de TIM2/3/4. Los labs que dejan su resultado en variables globales se ven con líneas `[watch]`. FDCAN sin arbitraje ni errores (C3.11). DAC y DMA del ADC, pendientes |
| 15 | GPU | El Ollama del proyecto, en su contenedor, con la GPU que haya. El Ollama del sistema no se usa |
| 16 | Portabilidad | Linux x86_64 de referencia; arm64, Windows con WSL2 y macOS con lista de pruebas. `LLM_BACKEND` = `cpu`, `nvidia`, `amd`, `vulkan` o `native`. Solo se declara verificado lo que se probó ([`portabilidad.md`](portabilidad.md)) |
| 17 | Modelos 3D de las Raspberry Pi | La Pi 5 usa el modelo CAD oficial (MIT); la Zero 2 W, un modelo propio con las medidas de los dibujos mecánicos (`mechanical.json`). Una prueba compara el GLB con esas medidas (±0,3 mm) |
| 18 | Servidor del curso | Se configura solo en Ajustes o con `firmlab start --server`, nunca por la URL; solo `https` o localhost. Sin cookies de terceros: los notebooks usan un servidor sin login |
| 19 | Lanzador | En Go con solo la biblioteca estándar; un binario por sistema; la guía siempre en el mismo puerto local; el perfil Lite no necesita Docker |
| 20 | Distribución | Canal de descarga, notebook mínimo, servidor por defecto y cadencia de versiones: valores neutros y configurables (hoy, archivos locales en `dist/release` y semver) |
| 21 | Calibración | Un JSON por chip (`formato: 1`) con la fuente (`nvm` u `otp`), los bytes crudos y los coeficientes con los nombres de sim-core, validado con zod |
| 22 | Veredicto de un modelo | Conversión: bueno si es exacta o difiere en 1 LSB. Estadísticos: bueno con \|error_medio\| ≤ 0,1·sd_real, razon_sd 0,8–1,25 y, en la IMU, razon_allan_1s 0,7–1,4; aceptable con el doble de margen; si no, pobre. Tiempos: bueno ±10 %, aceptable ±25 % |
| 23 | Datos medidos | CC‑BY‑4.0 con la atribución «Medido por Luciano Radrigan en una IM‑V2 de InertialMetrics». Sin texto de hojas de datos |
| 24 | NumPy | Para RPI‑26, con carga diferida: la rueda de Pyodide va en el build y el Worker la carga solo si el programa importa numpy |
| 25 | Tiempos | Modo «real» por defecto en los labs guiados y en Proyectos; «ideal» (sin tiempos) como opción |
| 26 | Calidad 3D | Automática por defecto: luz básica si el navegador dibuja por software o el equipo es modesto, y baja a básica si el visor cae de 24 FPS por 3 s. Etapa 21.6: si la básica sigue bajo 5 FPS por 5 s, «mínima»: la imagen de la galería con los puntos en 2D (`tools/board3d/still-points.ts`) y un botón para volver al 3D. Alta y básica se pueden fijar en Ajustes |
| 27 | Frameworks | El framework de una lección es un dato (`variants.json`), no una copia de la lección. Solo es ✅ lo que un control compila; lo que se agrega en la Etapa 22 queda ➕ hasta probarse en hardware. STM32duino usa USART2 como consola, como la HAL, para correr en el mismo Renode |
| 28 | Esquemático | Disposición propia y determinista, no ELK.js (EPL-2.0): un esquemático de proyecto tiene pocas formas (placa, piezas en columnas, pull-ups) y así no hay dependencia nueva, y la rejilla y las etiquetas quedan bajo control. Símbolos dibujados por FirmLab, nunca copiados de la librería de KiCad (CC-BY-SA). Archivo en formato de KiCad 9, que KiCad 10 abre; `PWR_FLAG` solo en ese archivo |
| 29 | Edición | Se mueve cada bloque entero (el símbolo con sus etiquetas), como desplazamiento desde la posición automática, el mismo en la hoja apaisada y en la vertical. Deshacer y rehacer cubren todo el proyecto, con un paso por pausa al escribir |

## 9. Riesgos

- Huecos de periféricos en QEMU (I²C, SPI, Wi‑Fi, BLE) → modelos propios y respaldo conductual o en WebAssembly.
- El STM32G474 no viene en Renode → plataforma propia, que crece por periférico.
- Costo de CPU por alumno al emular en el servidor → cuotas y cola; los motores del navegador no usan el servidor.
- Seguridad: los ZIP subidos, el código de los alumnos y los kits de placa son entrada no confiable
  (límites, sin rutas fuera de su carpeta ni enlaces, SVG sin scripts, archivos servidos con CSP sandbox).
- Licencias de terceros: Espressif, modelos 3D comerciales, términos de SnapEDA.
- Las pruebas de interfaz son sensibles a la carga de CPU.
