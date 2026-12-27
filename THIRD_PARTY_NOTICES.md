# Avisos de terceros e inventario de licencias

El código y el contenido propios de este repositorio se publican bajo la licencia MIT (`LICENSE`).
El material de terceros **conserva su propia licencia**. Lo que no es redistribuible **se excluye** del repositorio y de cualquier distribución.

Estado: inventario actualizado en la Etapa 5 (2026-12-03), con la confirmación del autor de los handbooks. Se actualiza en cada etapa que incorpore material nuevo.

---

## 1. Insumos originales (`source/`, fuera de git)

| Archivo | SHA‑256 | Origen |
|---|---|---|
| `esp-labs-main.zip` | `a7a7bcb88c439f7246f714b0c2e17075df15b1ded562320bd1f840043e8e18df` | github.com/agharsallah/esp-labs @ `72f1fc1f5cb81a5fadb4ccc97b29bf5fc68fa30b` |
| `esp-labs-web-main.zip` | `f17174d29050ab245870640b0713a6e9016778271248fa7bdb9ee36795fdab51` | github.com/agharsallah/esp-labs-web @ `8661f1b2d493423913e2571a4cc76fa282cf8c65` |
| `Embedded_Systems_Firmware_Handbook_v9_Detailed_Pin_Assignment_Overleaf.zip` | `000961e99bfdf1752a08fd816231069cef445bf8b4e42df62a55cc6c2f641ccd` | Handbook de firmware del curso (autor del curso) |
| `Handbook_PCB_v12_Overleaf.zip` | `864197635de1abce6fa1e1f17a3a1227d9bd2265b938ca09115ca3594ad4d893` | Handbook de PCB del curso (autor del curso) |
| `Now u can do this.mp4` | `63984b96427658d1a5ba2020dd308876dcc82eb542a3c1e0340b4852b97d87f1` | Grabación de esp-labs-web.vercel.app. Solo referencia visual; no se redistribuye |

---

## 2. Inventario

| Material | Licencia | Decisión | Notas |
|---|---|---|---|
| `esp-labs` (firmware, kit, apps) | MIT © 2026 Abderrehmen Gharsallah | ✅ Incluido en `upstream/esp-labs/` | Las librerías que descarga PlatformIO tienen sus propias licencias (ver §3) |
| `esp-labs-web` (código, ilustraciones SVG, traducciones) | MIT © 2026 Abderrehmen Gharsallah | ✅ Incluido como código derivado en `apps/web/`. La copia fijada (`upstream/esp-labs-web/`, sin uso desde la Etapa 2) se quitó en la 0.21.0; el origen es [github.com/agharsallah/esp-labs-web @ `8661f1b`](https://github.com/agharsallah/esp-labs-web/tree/8661f1b2d493423913e2571a4cc76fa282cf8c65) | Crédito visible en el diálogo "Acerca de" ("Hecho por…" original + "FirmLab está construida sobre ESP32 Labs…") |
| `esp-labs-web/docs/media/*.gif` | MIT (parte del repo) | ❌ No se copian | Capturas del sitio original (23 MB); no aportan a la plataforma |
| `esp-labs-web/docs-llm/esp32-s3/` (Technical Reference fusionado + `images/`) | © Espressif Systems | ❌ Excluido de la distribución | Hasta confirmar licencia. La web ya funciona sin él: las citas enlazan a los PDF oficiales de Espressif |
| Fuentes Archivo e IBM Plex Mono (Google Fonts) | SIL Open Font License 1.1 | ✅ Autoalojadas vía `@fontsource-variable/archivo` 5.3.0 y `@fontsource/ibm-plex-mono` 5.3.0 | Ya no hay peticiones a `fonts.googleapis.com` |
| Handbook de firmware v9: texto, código de `lab_projects/`, `tools/` | Del autor del curso → MIT (decisión 5) | ✅ Incluido en `packs/courses/firmware-v9/source/` | `05_bmi270_mqtt/reference/*_original_redacted.c` es código propio con datos sensibles retirados |
| Handbook de firmware v9: `figures/image1–18.jpg` | Del autor del curso → MIT | ✅ Incluido | Confirmado por el autor (2026-12-03): creación propia |
| Handbook PCB v12: texto y `examples/` propios | Del autor del curso → MIT | ✅ Incluido en `packs/courses/pcb-v12/source/` | |
| Handbook PCB v12: `assets/thermal_source/` (19 imágenes) | Extraídas de un PDF de terceros sin licencia de redistribución | ❌ Excluido | Lo indica el propio README del handbook. Los `.tex` ya no las usan: sus 13 figuras se dibujaron de nuevo en TikZ, propias (MIT), con las cifras ilustrativas que el texto ya citaba. La regla de `excluded-media.txt` sigue, por si alguna vuelve |
| Handbook PCB v12: texto *"adapted/condensed from"* | Basado en *Thermal Design Rules for Power Electronics PCB*, *PCB Design Engineering Guide*, Tektronix (*Probing Techniques*), Garg/Bahl/Bozzi, NXP UM10204, Analog Devices, Renesas | ✅ Incluido, con sus citas | Decisión del autor (2026-12-03): se publican dentro del handbook, consolidadas y referenciadas. Las referencias completas están en el apéndice E del handbook |
| Handbook PCB v12: `assets/lab/` (imágenes `img-028…051.jpg` y `lab_pages.pdf`) | Del autor del curso → MIT | ✅ Incluido | Confirmado por el autor (2026-12-03): creación propia |
| Handbook PCB v12: `assets/kicad_protocol/*.png` | Capturas de la interfaz de KiCad | ✅ Se incluye | Capturas de pantalla de software GPL con fines docentes |
| Handbook PCB v12: `assets/author_portrait.png` | Retrato del autor | ❌ Excluido por ahora | El autor decidirá más adelante |
| Documentación de STMicroelectronics (UM2505, datasheet STM32G474xB/xC/xE, RM0440) | © STMicroelectronics | 🔗 Solo enlazada desde `packs/boards/nucleo-g474re` | No se copia ni se cachea. Del UM2505 Rev 7 (tabla 15) se tomaron los datos de conexión de los pines (hechos, no texto) para el pack |
| Video de referencia | Grabación de un sitio de terceros | ❌ No se redistribuye | Solo referencia de UX |
| Librerías oficiales de KiCad 10.0.8 (símbolos, footprints, modelos 3D), dentro de la imagen `kicad/kicad:10.0.8-full` | CC‑BY‑SA 4.0 con excepción para los diseños que las usan | ✅ Usadas, no copiadas al repo salvo en diseños | El proyecto de referencia (`packs/courses/pcb-v12/kicad/`) incorpora símbolos y footprints, y su `board.glb` los modelos 3D: es un diseño, cubierto por la excepción. Las librerías de proyecto que arma el API copian un símbolo, un footprint y su STEP con un `README.txt` que indica su origen y licencia |
| Datos del BMI270 (`packs/components/bmi270`) | Hechos del datasheet de Bosch Sensortec, tomados del handbook de PCB (cap. 17) | ✅ Incluido | Solo datos (números y nombres de pines); el datasheet se enlaza, no se copia |
| Avatar de PhD Radrigan (`tools/avatar/source/phd-radrigan.svg`; en la web, `apps/web/src/assets/assistant/phd-radrigan*.svg/.webp`) | Dibujo del dueño del curso, que lo representa a él | ✅ Incluido, **MIT** (confirmada por el dueño en la Etapa 17) | Etapa 14.1: reemplaza al dibujo de la Etapa 10.3 (borrado). `tools/avatar/build.sh` pasa sus capas PNG a WebP y quita su `<style>`; la única edición de píxeles es rellenar con la camisa el hueco detrás de la mano derecha, que no se ve en reposo (prueba píxel a píxel). Los rasgos no se tocaron |
| Handbooks en PDF (`make theory-pdf`, vista Libro del lector) | Del autor del curso → MIT | ✅ Solo la variante pública | Compilada sin `assets/thermal_source/` ni el retrato (marcador «Figure not included (license)»); la compilación falla si se lee un archivo excluido. La variante `private` nunca se sirve |
| Videos de los tutoriales de KiCad (`make tutorial-videos`) | Propios → MIT | ✅ Se generan, no se versionan | Cuadros armados con la salida de `kicad-cli` sobre el proyecto de referencia (librerías oficiales de KiCad, excepción de diseño). Sin material excluido ni el video de referencia |
| Pasos ilustrados de los tutoriales (`packs/courses/pcb-v12/kicad/tutorials/*/views`) | Propios → MIT; muestran la ventana de KiCad 10 (GPL‑3.0) y proyectos hechos con sus librerías oficiales (excepción de diseño) | ✅ Incluidos | Línea P (P8.2): capturas de KiCad 10 tomadas por el propio curso en un contenedor (`make tutorial-steps`), sin rutas ni nombres personales. KiCad es marca de su proyecto y se nombra solo para decir qué programa se ve |
| Arduino Uno R3: kit `packs/boards/arduino-uno-r3` (dibujo `top.svg`, `pins.csv`, `board.json`) | Propios → MIT | ✅ Incluido | Dibujados por el curso (`tools/board3d/uno.py`, ahora solo el dibujo); de Arduino se tomaron solo hechos (medidas 68,58 × 53,34 mm, posiciones de los conectores, nombres de pines). "Arduino" se usa solo para nombrar la placa |
| Arduino Uno R3: modelo 3D (`packs/boards/arduino-uno-r3/models/board.glb` y `board-lite.glb`) y su imagen `board-renders/arduino-uno-r3.webp` | **CC BY‑SA 4.0** (Arduino), `LICENSE-board-model.txt` junto al modelo y `asset.copyright` del GLB | ✅ Incluido, derivado | Etapa 25. Derivado del diseño oficial `UNO-TH_Rev3e.brd` del archivo «CAD files» de docs.arduino.cc/hardware/uno-rev3 (`A000066-cad-files.zip`, SHA‑256 `532b306c…845ec820`, licencia CC BY‑SA 4.0 en su `License.txt`) con KiCad 10.0.8 y los modelos 3D de la librería oficial de KiCad (CC BY‑SA 4.0 con su excepción de diseño); el USB‑B es propio (`tools/board3d/usb_b.py`). Materiales del taller 3D. La serigrafía conserva las marcas del diseño original (Arduino, UNO), que son de Arduino: el modelo no implica respaldo de Arduino. El archivo de Arduino no se versiona; se rehace con `tools/board3d/uno-oficial.sh` |
| Raspberry Pi Zero 2 W: modelo 3D (`packs/boards/raspberry-pi-zero-2w/models/board.glb` y `board-lite.glb`) | Propio → MIT | ✅ Incluido | Etapa 25. Hecho por el curso en Blender (`firmlab-modelos/scripts/zero2w.py`) con medidas del plano mecánico oficial y de la hoja de test pads de Raspberry Pi Ltd (solo hechos: no se copia nada de ellos). El color de la máscara se tomó de fotos oficiales. Sin logos |
| Módulo ESP32‑S3‑WROOM‑1: modelo 3D (`packs/boards/esp32-s3-wroom-1/models/board.glb`) | Propio → MIT | ✅ Incluido | Línea P (P4.2). Hecho por el curso en Blender (`taller/modelos/scripts/wroom.py`) con las medidas de la hoja de datos de Espressif y la posición de los pads de la huella de KiCad (solo hechos). El recorrido de la antena es ilustrativo y los números sobre el blindaje son una ayuda del curso. Sin logos; las letras se trazan con Inter (SIL OFL 1.1), que trae Blender |
| Componentes de los circuitos (`packs/circuits/parts.json`) | Hechos: número, nombre y tipo de cada pin → datos del curso | ✅ Incluidos | Línea P. Tabla de pines cotejada con los símbolos de las librerías oficiales de KiCad 10; el dibujo es propio y cada pieza enlaza su hoja de datos. No se copia ningún símbolo ni huella: el archivo que se baja nombra las huellas de KiCad |
| Raspberry Pi 5: modelo 3D del fabricante (`packs/boards/raspberry-pi-5/models/board-cad.glb`) | © 2026 Raspberry Pi Ltd, MIT (`LICENSE-board-cad.txt` junto al modelo, y `asset.copyright` del GLB) | ✅ Incluido, convertido | Derivado del STEP oficial «RP‑010082‑CA‑1 With Graphics» (SHA‑256 `625683b4…478b3e0`) con `tools/board3d/pi5.sh` (OpenCascade 7.8 + gltfpack 1.1, sin simplificar). El STEP original no se versiona. El modelo dibujado por el curso (`board.glb`) queda como respaldo. **Modificado en la Etapa 19:** solo materiales y acabado (materiales PBR, barniz en la máscara, sombras de contacto horneadas), sin tocar la geometría; lo dicen `LICENSE-board-cad.txt` y `extras.redesign` del GLB. **Etapa 20:** `board-cad-lite.glb`, el mismo modelo con menos triángulos para la calidad básica, bajo la misma licencia |
| IM-V2: kit `packs/boards/im-v2` (modelos `board.glb` y, desde la Etapa 20, `board-lite.glb` para la calidad básica; vista `top.svg`, `pins.csv`, `board.json`) y su imagen `board-renders/im-v2.webp` | © InertialMetrics, todos los derechos reservados | ✅ Incluido y publicado con autorización de InertialMetrics (confirmada por el dueño del repositorio el 2026-12-14) | Derivado de su diseño en Fusion 360 (`.brd`/`.sch`) con `tools/kit/eagle_kit.py`, y de su STEP (SHA‑256 `79e9562f…`) con `tools/board3d/step_board.py` y gltfpack 1.1. Los originales (STEP, `.f3z`, esquemático) no se versionan. Para reutilizar estos archivos fuera de FirmLab hay que pedir permiso a InertialMetrics En la Etapa 19 el `board.glb` se volvió a texturizar (materiales y sombras de contacto; misma geometría y mismo `copyright`) |
| Datos medidos en una IM-V2 (modelos de sensor `packs/components/*/models/*-chip-a`, sus capturas y calibraciones, y los tiempos `packs/components/*/timing/chip-a.json`) | CC-BY-4.0, con la atribución «Medido por Luciano Radrigan en una IM-V2 de InertialMetrics» (campo `atribucion`/`licencia` de cada archivo) | ✅ Incluido | Etapas 17 y 18 (contrato con el banco de pruebas, D3). Solo mediciones propias: ningún texto de hojas de datos |
| Imágenes de las placas en la portada (`apps/web/src/assets/board-renders/*.webp`) | Capturas de los modelos 3D de la propia guía (`tools/board3d/renders.sh`): las del curso → MIT; la de la Raspberry Pi 5, del modelo CAD de Raspberry Pi Ltd → MIT; la del Arduino Uno R3 (Etapa 25), de su modelo derivado de Arduino → CC BY‑SA 4.0 | ✅ Incluido | Sin fondo, recortadas; se regeneran con el script |
| Candidatos CAD no publicados (Arduino Uno R3 de terceros, proyecto Altium MB1367 de ST, GOOUUU ESP32‑S3, Pi Zero 2 W 3MF/STL) | Sin licencia verificada, ST OPLA o CC BY‑SA ambigua | ❌ No se redistribuyen | Evaluados en local (docs/3d-board-audit.md). Desde la Etapa 25 el Uno y la Zero 2 W tampoco usan esos modelos: ver sus filas |
| Plano de la ESP32‑S3‑DevKitC‑1 (Espressif) | © Espressif Systems | 🔗 Solo consultado | Se tomaron medidas (separación de 25,40 mm entre las filas de pines) para el proyecto de referencia |
| Bloques adaptados de Nebula Edge (`packs/blocks/*` con `provenance.origin: "adapted"`) | Sin licencia publicada en el repositorio de origen; autor: Gabriel Díaz Carrasco | ✅ Incluido y publicado con autorización del autor (confirmada por el dueño del repositorio el 2026-12-09) | Etapa 16. Ver §5. No se trajeron MAC, IP, SSID ni claves, ni datos de `mediciones/` ni de `ml/archive/`: solo cifras resumidas y citadas |
| `bmi270_config_file[]` (`packs/blocks/bmi270/include/bmi270_config_file.h`) | BSD‑3‑Clause, © 2023 Bosch Sensortec GmbH | ✅ Incluido con su aviso | De boschsensortec/BMI270_SensorAPI, etiqueta v2.113.0 (bmi270.c @version v2.86.1, 2023‑05‑03). Igual byte a byte al que usaban Nebula Edge y `05_bmi270_mqtt`. Aviso completo en §5 |
| wasi-sdk **34.0** (clang 23.1 + wasi-libc @ `2e6fb9d8`), dentro de la imagen `firmlab/wasm-worker:dev` (`infra/docker/wasm-worker.Dockerfile`, tarball verificado por SHA‑256) | Apache‑2.0 WITH LLVM‑exception (wasi-sdk, LLVM, compiler-rt) | ✅ Usado, no copiado al repo | Etapa 17.5: compila los labs de sensores de la ESP32 a WebAssembly. La excepción LLVM no pide aviso por el código de compiler-rt que queda dentro de un binario |
| Lo que wasi-libc deja dentro de cada `.wasm` (`packages/sim-core/fixtures/wasm/*.wasm`, servidos por la guía) | wasi-libc: Apache‑2.0 WITH LLVM‑exception / Apache‑2.0 / MIT (a elección; se usa MIT); musl: MIT © 2005‑2020 Rich Felker, et al.; cloudlibc: BSD‑2‑Clause © 2015‑2017 Nuxi; dlmalloc: CC0 | ✅ Incluido con sus avisos | Etapa 17.5. Los avisos completos van junto a los binarios, en `packages/sim-core/fixtures/wasm/NOTICE.md` (y el de Bosch en §5, porque `bmi270.wasm` lleva su archivo de configuración) |

---

## 3. Dependencias previstas (se fijarán en las etapas indicadas)

| Componente | Licencia | Uso | Etapa |
|---|---|---|---|
| Dependencias npm de `esp-labs-web` (React, React Router, TanStack Query, zod, i18next, three.js, Vite…) | MIT / ISC / BSD / Apache‑2.0 (según cada paquete) | Frontend | 1 |
| PlatformIO Core | Apache‑2.0 | Compilación de firmware | 1 |
| Arduino‑ESP32 / pioarduino, ESP‑IDF | LGPL‑2.1 / Apache‑2.0 | Toolchains de firmware (se descargan, no se copian) | 1 |
| Librerías Arduino (Adafruit GFX/ST7789/BusIO, ArduinoJson, ESPAsyncWebServer, AsyncTCP, WebSockets, NimBLE‑Arduino) | BSD / MIT / LGPL / GPL / Apache‑2.0 (según cada librería) | Firmware de los labs (se descargan, no se copian) | 1 |
| Adafruit BusIO 1.17.4, DHT sensor library 1.4.7, OneWire 2.3.8, DallasTemperature 4.1.0, RTClib 2.1.4, ArduinoJson 7.4.3, Bounce2 2.71.0 | MIT | Librerías que puede incluir un proyecto: se bajan a la imagen de compilación con versión y SHA‑256 fijos (`infra/docker/arduino-libs/libs.json`), con su licencia; no se copian al repositorio | P7 |
| Adafruit GFX Library 2.0.1 (una de sus fuentes, BSD de 3 cláusulas), Adafruit SSD1306 2.5.18, Adafruit BME280 Library 2.3.0 | BSD de 2 y 3 cláusulas | Librerías que puede incluir un proyecto: se bajan a la imagen de compilación con versión y SHA‑256 fijos (`infra/docker/arduino-libs/libs.json`), con su licencia; no se copian al repositorio | P7 |
| Adafruit Unified Sensor 1.2.0 | Apache‑2.0 | Librerías que puede incluir un proyecto: se bajan a la imagen de compilación con versión y SHA‑256 fijos (`infra/docker/arduino-libs/libs.json`), con su licencia; no se copian al repositorio | P7 |
| MFRC522 1.4.12 | Unlicense | Librerías que puede incluir un proyecto: se bajan a la imagen de compilación con versión y SHA‑256 fijos (`infra/docker/arduino-libs/libs.json`), con su licencia; no se copian al repositorio | P7 |
| QEMU de Espressif `esp-develop-9.2.2-20261109` (binarios oficiales) y `qemu-esp32s3-edu` | GPL‑2.0 (el parche: GPL‑2.0‑or‑later) | Emulación ESP32 (`infra/docker/emulator-qemu`, `infra/docker/emulator-qemu-edu`). `qemu-esp32s3-edu` es ese tag más el parche `packs/emulators/qemu-esp32s3/edu/0001-edu-gpio-ledc-rmt.patch` (y los que le siguen, `0002` a `0006`), todos públicos: la imagen se compila desde esa fuente. Proceso aparte, nunca se enlaza con el código MIT | 1 (spike), 6 ✅ |
| Renode 1.17.1 (portable) | MIT | Emulación STM32 (`infra/docker/emulator-renode`) | 1 (spike), 6 ✅ |
| Node.js 24.14.0 (binario de `node:24.14.0-slim`) | MIT | Etapa 27: corre el servidor de dispositivos de sim-core dentro de las imágenes `emulator-qemu-edu` y `emulator-renode`, en un proceso aparte | 27 ✅ |
| pandoc 3.6.4 (imagen `pandoc/core:3.6.4`) | GPL‑2.0 o posterior | Herramienta de build de la teoría (`make theory`): convierte el LaTeX a JSON. No se distribuye ni se enlaza; su salida (el texto del autor) sigue bajo MIT | 4 |
| KaTeX 0.19.1 (código y fuentes) | MIT | Fórmulas de la teoría en la web; se distribuye en el build | 4 |
| TeX Live (`pdflatex`, `latexmk`, TikZ, `standalone`) y poppler (`pdftocairo`) | LPPL / GPL (según cada paquete) | Imagen `firmlab/texlive`: compila los dibujos TikZ a SVG y el PDF de los handbooks. No se distribuyen | 4, 10 ✅ |
| PDF.js (`pdfjs-dist` 6.5.438) | Apache‑2.0 | Visor de la vista Libro del lector de teoría. Se distribuye en el build (el worker es un archivo propio, sin CDN) | 10 ✅ |
| FFmpeg 6.1 (imagen `jrottenberg/ffmpeg:6.1-ubuntu`, con libx264 y libvpx) | GPL‑2.0 o posterior (por libx264) | Herramienta de build de `make tutorial-videos`: codifica MP4 y WebM. No se distribuye; los videos son salida propia | 10 ✅ |
| Ghostscript (dentro de la imagen de KiCad) | AGPL‑3.0 | Rasteriza los PDF de `kicad-cli` para los videos. Proceso aparte, no se distribuye | 10 ✅ |
| GNU Arm Embedded (`gcc-arm-none-eabi` 12.2, Debian) + newlib | GPL‑3.0 con excepción de runtime / BSD | Compilación de firmware STM32 en el build worker | 1, 6 ✅ |
| PlatformIO `ststm32@19.6.0` con `framework-stm32cubeg4` (STM32Cube HAL, CMSIS) | BSD‑3‑Clause / Apache‑2.0 | HAL de ST para los labs ST‑2x (`packs/firmware/nucleo-g474re`). Se descarga a `.cache/platformio`; no se copia al repo | 6 ✅ |
| STM32duino (`framework-arduinoststm32` 4.21200.0, Arduino_Core_STM32 2.12.0) por PlatformIO `ststm32@19.6.0` | BSD‑3‑Clause / LGPL‑2.1 (según cada archivo) | Núcleo Arduino de los labs STA‑0x (`packs/firmware/nucleo-g474re-arduino`). Se descarga a `.cache/platformio`; no se copia al repo | 22 ✅ |
| CLI de Docker 29.1.3 (binario estático) | Apache‑2.0 | Imagen `firmlab/runner`: lanza los contenedores de compilación y emulación | 6 ✅ |
| FastAPI 0.165.1, uvicorn 0.55.0, websockets 17.4, opentelemetry-api 1.45.3 | MIT / BSD‑3‑Clause / Apache‑2.0 | `apps/runner` (y `opentelemetry-api` también en `apps/api`) | 6 ✅ |
| Caddy 2.11.9 (imagen `caddy:2.11.9`) | Apache‑2.0 | Proxy del despliegue: TLS, cabeceras y archivos estáticos (`infra/deploy/Caddyfile`). Proceso aparte | 8 ✅ |
| oauth2-proxy v7.15.6 (imagen `quay.io/oauth2-proxy/oauth2-proxy`) | MIT | Login institucional opcional (OIDC). Proceso aparte | 8 ✅ |
| mock-oauth2-server 7.0.2 (imagen `ghcr.io/navikt/mock-oauth2-server`) | MIT | Solo pruebas: proveedor OIDC falso de `make deploy-test-auth`. No se despliega | 8 ✅ |
| `avr8js` 0.21.1 (© Uri Shaked, github.com/wokwi/avr8js) | MIT | Emulación del Arduino Uno en el navegador (`packages/sim-core/src/avr`, en un Web Worker) | 11 ✅ |
| Pyodide 314.0.8 (npm `pyodide`, © Pyodide contributors) con CPython 3.14 y su biblioteca estándar | MPL‑2.0 (Pyodide) / PSF License (CPython) / licencias de los módulos compilados que trae (SQLite: dominio público; zlib, libffi, etc.) | La Raspberry Pi en el navegador (Etapa 14.3): `pyodide.mjs`, `pyodide.asm.*`, `python_stdlib.zip` y `pyodide-lock.json` se copian sin cambios a `pyodide/314.0.8/` del sitio (`apps/web/tools/pyodide/vite-plugin.ts`). Se carga solo al ejecutar un programa de la Pi, sin CDN. Archivos de MPL‑2.0 sin modificar: su código fuente está en github.com/pyodide/pyodide (tag 314.0.8) | 14 ✅ |
| gpiozero 2.0.1.post3 (© Ben Nuttall, Dave Jones y colaboradores) y colorzero 2.0 (© Dave Jones) | BSD‑3‑Clause | Ruedas sin modificar en `apps/web/vendor/pi/` (sha256 en su README, comprobados en el build), servidas junto a Pyodide. Se usa la `MockFactory` de gpiozero; `smbus2` y `spidev` son sustitutos escritos aquí (`apps/web/src/features/emulator/pi/python/`), sin código de esos paquetes | 14 ✅ |
| PlatformIO `atmelavr@5.1.0` con el núcleo Arduino AVR, avr-gcc y avr-libc | LGPL‑2.1 (núcleo Arduino) / GPL‑3.0 con excepción de runtime (avr-gcc) / BSD (avr-libc) | Compilación de los labs UNO‑0x (`packs/firmware/arduino-uno-r3`). Se descarga a `.cache/platformio`; no se copia al repo. Los `.hex` de prueba (`packages/sim-core/fixtures/uno`) llevan el núcleo compilado: se acompañan de su origen en el README de la carpeta; el código fuente del núcleo es el publicado por Arduino | 11 ✅ |
| `rp2040js` | MIT | Emulación en navegador | según demanda |
| KiCad 10.0.8 / `kicad-cli`, `pcbnew` (imagen `kicad/kicad:10.0.8-full`) | GPL‑3.0 | Imagen `firmlab/kicad-worker`: el API la llama como proceso aparte (y `pcbnew` desde Python dentro de esa imagen); el código MIT de la web nunca se enlaza con KiCad | 5 ✅ |
| FastAPI 0.165.1, uvicorn 0.55.0, python-multipart 0.0.34 | MIT / BSD‑3‑Clause / Apache‑2.0 | `apps/api` | 5 ✅ |
| pytest 9.2.0, httpx2 2.17.1 | MIT / BSD‑3‑Clause | Tests del API (no se distribuyen) | 5 ✅ |
| pillow 11.1.0 | MIT‑CMU | Tests del API sin la imagen de KiCad, que ya lo trae (no se distribuye) | T0 ✅ |
| Librerías oficiales de KiCad (símbolos, footprints, modelos 3D) | CC‑BY‑SA 4.0 con excepción de uso en diseños | Búsqueda de componentes, índice local (ver §2) | 5 ✅ |
| `@wayrisignals/kicad-webview` 2.0.5 (© wayri; incluye Three.js 0.171.0 y fzstd 0.1.1) | MPL‑2.0 (Three.js y fzstd: MIT) | Línea P (P8.1): visor de placas y esquemáticos en los tutoriales de KiCad. Paquete npm sin modificar; sus archivos salen en el sitio como `assets/kicad-viewer-*.js` y cargan solo al abrir el visor, sin pedir nada a internet. Código fuente de esa versión: <https://github.com/wayri/kicad-webview/tree/v2.0.5>. Dibuja los textos con otra tipografía, así que la referencia sigue siendo la imagen de `kicad-cli` | P8 ✅ |
| KiCanvas | MIT | Visor de esquemáticos y PCB. **No se usa**: no está en npm; se eligió `@wayrisignals/kicad-webview` | descartado |
| SnapEDA | Términos propios del servicio | Solo enlace a la búsqueda; nada se descarga ni se cachea | 5 ✅ |
| `easyeda2kicad` (opcional) | AGPL‑3.0 | CLI aparte, nunca enlazado. No se usó | — |
| Ollama 0.40.13 (imagen `ollama/ollama:0.40.13`, incluye llama.cpp) | MIT | Servidor del LLM local (servicio `ollama`, perfil `ollama`, red interna sin Internet). Proceso aparte | 7 ✅ |
| Qwen3.5‑9B (`qwen3.5:9b`) y Qwen3‑Embedding‑0.6B (`qwen3-embedding:0.6b`) | Apache‑2.0 | Pesos del asistente. Se descargan con `make assistant-models` a `.cache/ollama`; no se versionan ni se distribuyen | 7 ✅ |
| sqlite-vec 0.1.9, httpx 0.29.0 | MIT o Apache‑2.0 / BSD‑3‑Clause | `apps/api`: índice vectorial del asistente en SQLite y cliente de Ollama | 7 ✅ |
| paho-mqtt 2.1.0 (opcional, en la Pi) | EPL‑2.0 / EDL‑1.0 | Bloque `mqtt-telemetry-sub`: no se copia; las pruebas y el navegador usan un cliente falso | 16 |
| bleak 0.22.3 (opcional, en la Pi) | MIT | Bloque `ble-config-client`: no se copia; las pruebas usan un nodo falso | 16 |
| NumPy 2.4.6, el paquete compilado por Pyodide 314.0.8 (`numpy-2.4.6-cp314-cp314-pyemscripten_2026_0_wasm32.whl`, © NumPy Developers) | BSD‑3‑Clause (NumPy); la rueda incluye además componentes bajo 0BSD, MIT, Zlib y CC0‑1.0 (`License-Expression` de su METADATA: pocketfft, lapack_lite, libdivide, highway, generadores de `numpy.random`…) | Etapa 18.7 (decisión D4): rueda sin modificar en `apps/web/vendor/pi/`, sha256 `a292c1f5…7fabdf` igual al de `pyodide-lock.json`; el sitio la sirve junto al lock y el Worker la carga solo si el programa importa numpy (RPI‑26). Los textos completos de todas esas licencias viajan dentro de la rueda (`numpy-2.4.6.dist-info/licenses/`) | 18 ✅ |
| smbus2 0.5.1 (opcional, en la Pi) | MIT | Bloque `bme688-smbus`: no se copia; las pruebas y Pyodide usan un bus falso | 16 |
| Imagen `eclipse-mosquitto:2.0.20` | EPL‑2.0 / EDL‑1.0 | Bloque `mosquitto-broker`: proceso aparte para las placas reales; no se copia | 16 |
| knip 6.56.2 | ISC | Etapa 20.2: buscar archivos y exportaciones sin uso. Se corrió una vez en Docker (`npx knip@6.56.2` en `node:24.14.0-slim`); no se instala ni queda en el repo | 20 ✅ |
| git-filter-repo 2.47.0 | MIT | Etapa 20.3: limpiar la historia en un espejo aparte (`python:3.13.18-bookworm`). Herramienta del dueño, fuera del repo; no se distribuye | 20 ✅ |
| fflate 0.8.3 (la copia que trae three.js en `three/addons/libs/fflate.module.js`) | MIT | Los ZIP del asistente de modelos, del kit de placa y, desde la Etapa 20.4, del código generado de un proyecto | 17, 20 ✅ |
| ESP-IDF v5.5.5 (imagen `espressif/idf:v5.5.5`) | Apache‑2.0 | Etapa 20.4: `make codegen-examples` compila el código generado para la ESP32-S3 y la IM-V2. Proceso aparte; no se distribuye | 20 ✅ |

---

## 4. Texto de la licencia MIT de los repositorios base

Aplica a `esp-labs` y `esp-labs-web` y a todo el código derivado de ellos en este repositorio.

```
MIT License

Copyright (c) 2026 Abderrehmen Gharsallah

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 5. Bloques de la Etapa 16 (`packs/blocks/`)

### Nebula Edge

Los bloques con `"origin": "adapted"` en su `block.json` se reescribieron a partir del repositorio Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio. Cada archivo fuente lo dice en su cabecera: «Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio».

**Estado: autorizado.** El dueño del repositorio confirmó el 2026-12-09 que el autor autorizó publicar estos bloques en FirmLab, y también las cifras resumidas de `mediciones/` que citan las notas de IOT‑03, IOT‑04 e IOT‑07. El repositorio de origen no trae archivo de licencia: si el autor elige una, se anotará aquí. `packages/pack-schema` exige `"status": "ok"`, el autor y el origen en todo bloque adaptado.

No se trajo: MAC reales, IP de la red del laboratorio, SSID ni claves (tampoco las de prueba), `.env`, semillas de la base con equipos reales, los datos de `mediciones/` ni de `ml/archive/`, el dataset CWRU ni el pinout de las placas IM‑V1 e IM‑V2 (el de la IM‑V2 se publica aparte desde el 2026-12-14, sacado del diseño de InertialMetrics y con su autorización: ver la fila de la IM-V2 arriba). De `mediciones/` solo se citan cifras resumidas (tamaños de mensaje, pérdidas, deriva del reloj), como pruebas piloto.

### Bosch Sensortec: archivo de configuración del BMI270

`packs/blocks/bmi270/include/bmi270_config_file.h` contiene el arreglo `bmi270_config_file[]` de https://github.com/boschsensortec/BMI270_SensorAPI (etiqueta v2.113.0; `bmi270.c` @version v2.86.1, @date 2023‑05‑03), sin cambios. Aviso y licencia, copiados del repositorio oficial:

```
Copyright (c) 2023 Bosch Sensortec GmbH. All rights reserved.

BSD-3-Clause

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright
    notice, this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright
    notice, this list of conditions and the following disclaimer in the
    documentation and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
    contributors may be used to endorse or promote products derived from
    this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS
FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE
COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT,
INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION)
HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT,
STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING
IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
POSSIBILITY OF SUCH DAMAGE.
```
