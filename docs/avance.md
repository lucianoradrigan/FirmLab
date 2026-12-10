# Avance de FirmLab

Resumen de todo lo hecho hasta el 2026-12-09: qué trae cada etapa, cómo se comprobó, qué no
se pudo comprobar y qué decisiones quedan pendientes. El detalle de cada etapa está en
[`PLAN.md`](../PLAN.md) (§5, registro de etapas); los cambios visibles, en
[`CHANGELOG.es.md`](../CHANGELOG.es.md).

## En una frase

FirmLab es una plataforma web, autoalojada y que funciona sin Internet, para aprender
programación de microcontroladores y diseño de PCB. Trae labs guiados en cinco placas con
simulación y emulación, proyectos de varias placas y de IoT, la teoría de los dos handbooks, las
herramientas de KiCad, una biblioteca de bloques de sensores e IoT, fichas de protocolos y un
tutor con un LLM local (PhD Radrigan).

## Etapas

| Etapa | Qué trajo | Estado |
|---|---|---|
| 0 | Insumos en `source/` (sin versionar), licencia MIT, `THIRD_PARTY_NOTICES.md` con las huellas de los insumos | ✅ |
| 1 | Monorepo pnpm, copias fijadas de los repos base en `upstream/`, Docker Compose, fuentes autoalojadas; spikes de QEMU ESP32‑S3 y Renode STM32G474 | ✅ |
| 2 | Board pack de la ESP32‑S3 sin cambio visible (snapshots de paridad), `pack-schema` | ✅ |
| 3 | `sim-core` y el contrato `SimAdapter`; segunda placa, NUCLEO‑G474RE | ✅ |
| 4 | Teoría: los handbooks en LaTeX convertidos a la web (`make theory`), mapa teoría ↔ práctica | ✅ |
| 5 | KiCad: lecciones, calculadoras, visor, ERC/DRC con KiCad 10 real y búsqueda de piezas | ✅ |
| 6 | Compilación y emulación real: runner con QEMU (ESP32‑S3, con un parche para GPIO/LEDC/RMT) y Renode (STM32) | ✅ en lo central; los dispositivos I²C/SPI en QEMU siguen pendientes |
| 7 | Asistente con LLM local (Ollama), RAG con citas sobre los handbooks y el código | ✅ |
| 8 | Despliegue universitario: Caddy con TLS, login institucional opcional, respaldos, guía para docentes | ✅ |
| 9 | Multiplaca: inglés por defecto, galería de placas con 3D, packs de MCU, alta de placas sin código (`#/boards/new`) | ✅ |
| 10 | Una placa activa en toda la app, portada, tutor sin dar la solución, la teoría como libro (PDF), Raspberry Pi, tutoriales de KiCad con videos | ✅ |
| 11 | Arduino Uno con 5 labs emulados en el navegador (avr8js), paridad de STM32 en Renode, tutor más rápido, modelos 3D de las Pi, `make doctor` y cualquier GPU | ✅ salvo instalar la GPU |
| 12 | Distribución: lanzador `firmlab` para 6 sistemas, perfiles Lite (sin Docker), Standard y Full, avance como archivo, servidor del curso medido | ✅ |
| 13 | Nombre FirmLab; Labs con Guiados y Proyectos; catálogo de piezas y cableado validado; matriz de simulación; hoja de datos para los cinco chips; PhD Radrigan animado | ✅ |
| 14 | Avatar nuevo, Labs en tres páginas, Raspberry Pi en el navegador (Pyodide), hoja de datos pareja en las cinco placas, solo inglés y español, el correo fuera del handbook y de la historia | ✅ |
| 15 | La hoja de datos parte de la placa activa; Diseño de PCB rediseñado; la Pi explica lo que no puede correr; `make web-ai` en un comando; reproductor del descenso 3D | ✅ |
| 16 | Sensores e IoT: 21 bloques, temas Sensores (SEN‑01…06) e IoT (IOT‑01…08), RPI‑BME, proyectos IoT con red simulada, Mosquitto | ✅ |
| Después de 16 | Fichas de protocolos de comunicación (I²C, SPI, Wi‑Fi, BLE, UDP, TCP, MQTT, protobuf, JSON, CSV) | ✅ |

## Cifras al cierre

| Qué | Cuánto |
|---|---|
| Placas | 5: ESP32‑S3 DevKitC‑1, NUCLEO‑G474RE, Arduino Uno R3, Raspberry Pi 5 y Zero 2 W |
| Labs | 75 en total; 54 en la ESP32‑S3, 10 en las Pi, 6 en la NUCLEO, 5 en el Uno; 20 escritos paso a paso |
| Bloques | 21 (14 en C para ESP‑IDF, 6 en Python, 1 configuración de Mosquitto) |
| Piezas del catálogo | 17, con citas de sus hojas de datos |
| Protocolos | 10 fichas |
| Pruebas | `make check`: pack-schema 195, sim-core 41, content-tools 11, web 787 (+1 omitida); API 163; bloques 2 en C + 34 pytest |
| Idiomas | Inglés y español |

## Cómo se comprueba cada cambio

- `make check` (tipos, lint y pruebas) en cada commit, y `make build`.
- `make api-test` contra KiCad real; `make blocks-build` y `make blocks-test` para los bloques.
- Un recorrido en Chromium a 1280 y 390 px de las páginas tocadas: sin errores de consola y sin
  scroll horizontal.

## Lo que no está comprobado

- **Placas reales:** ningún bloque de la Etapa 16 corrió en hardware. Compilan, los drivers leen
  bien contra modelos de los sensores en el emulador del Uno y en la Pi del navegador, y los
  bloques Python pasan pytest con paho y bleak falsos.
- Los `CMakeLists.txt` de los bloques con `idf.py` (se compilaron con la toolchain de PlatformIO).
- El suscriptor con paho real contra Mosquitto (el broker sí se probó con `mosquitto_pub`/`sub`).
- QEMU de la ESP32‑S3 no tiene I²C: los labs de sensores de la ESP32 no se emulan.
- Pyodide sin JSPI (Safari) solo se probó con el aviso.
- Las evaluaciones del tutor no se corrieron en esta máquina (no hay modelos en `.cache/ollama`).
- Algunas secciones de hojas de datos y normas quedaron marcadas «to be checked».

## Decisiones del dueño pendientes

1. **Licencia del código adaptado de Nebula Edge** (bloques de la Etapa 16).
   `THIRD_PARTY_NOTICES.md` dice «pendiente: confirmar la licencia con el autor antes de publicar».
2. **Cifras de `mediciones`**: si se pueden citar en público. Hoy aparecen en las notas de
   IOT‑03, IOT‑04 e IOT‑07 con el aviso de que falta autorización.
3. Si la placa IM‑V2 pasa a ser una placa de FirmLab.
4. QEMU con I²C como etapa propia (estimado: 2 a 4 días).
5. Licencia del dibujo del avatar de PhD Radrigan.
6. Nivel 2 de la Pi (QEMU raspi3b) y modelos 3D del Uno, la Zero 2 W y la ESP32.
7. Correo de autor de los commits (hoy, el personal) y la publicación de las ramas.

## Ramas

Cada etapa se hizo en su rama sobre la anterior: `etapa-13-firmlab`, `etapa-14`, `etapa-15`,
`etapa-16` y `protocolos`. `backup/*` guarda las ramas antes de que se quitara el correo de la
historia. Hasta este documento, nada de las etapas 13 a 16 está publicado en GitHub.
