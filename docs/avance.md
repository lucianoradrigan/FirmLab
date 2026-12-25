# Avance de FirmLab

Resumen de todo lo hecho hasta el 2026-12-19 (versión 0.27.1): qué trae cada etapa, cómo se comprobó, qué no
se pudo comprobar y qué decisiones quedan pendientes. La arquitectura y las decisiones están en
[`arquitectura.md`](arquitectura.md); los cambios visibles, en
[`CHANGELOG.es.md`](../CHANGELOG.es.md).

## En una frase

FirmLab es una plataforma web, autoalojada y que funciona sin Internet, para aprender
programación de microcontroladores y diseño de PCB. Trae labs guiados en cinco placas con
simulación y emulación (y una sexta, la IM‑V2, con su kit de placa), proyectos de varias placas y de IoT, la teoría de los dos handbooks, las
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
| 6 | Compilación y emulación real: runner con QEMU (ESP32‑S3, con un parche para GPIO/LEDC/RMT) y Renode (STM32) | ✅; los dispositivos I²C/SPI de QEMU y Renode llegaron en la Etapa 27 |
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
| PR #2–#4 | Placa IM‑V2 de InertialMetrics como kit (pines, modelo 3D, documentos; con autorización), explorador 3D que pinta la pieza elegida, pinout por conector | ✅ |
| 17 | Modelos de sensor (formato común con el banco de pruebas, cuatro tipos, ficha y gráfico en vivo), drivers de la ESP32 en WebAssembly (labs SEN‑01…05 en el navegador), asistente para crear un modelo desde un CSV | ✅ |
| 18 | Tiempos reales: los sensores tardan lo medido en una placa real (NACK al reiniciar, duración de la medición, dato listo que se borra al leer, costo del bus), en WebAssembly, avr8js y Pyodide; registro I²C; NumPy en la Pi del navegador | ✅ |
| Después de 18 | Calculadora de consumo y comparador de placas; medidor de consumo en el emulador del Uno y de los labs SEN; hoja de datos con consumo y página de sensores; la placa en 3D en los labs | ✅ |
| 19 | Consolidación en una versión (0.19.0): modelos 3D nuevos de IM‑V2, Uno, Zero 2 W y Pi 5; ESP32 y NUCLEO con los mismos materiales; ajuste «Calidad 3D» automático; la versión en «Acerca de» | ✅ |
| 20 | Proyectos completos (0.20.0): el código de cada placa listo para compilar (ESP-IDF, Arduino, STM32 HAL, Python), el esquemático eléctrico exportable a KiCad y el montaje en 3D, los tres unidos a la simulación; modelos 3D livianos de la IM‑V2 y la Pi 5; el asistente de modelos usa D2 | ✅ |
| 21 | La simulación contrastada con la IM‑V2 en el banco (0.21.0): sensores en reposo juzgados con su hoja de datos, esperas del I²C y del motor WebAssembly como en la placa, el BMA530 en el bus, los LED propios de cada placa en Proyectos → Código, calidad 3D «mínima» | ✅ |
| 22 | Un tema, varios frameworks (0.22.0): matriz de paridad (`variants.json`, `paridad-frameworks.md`), labs ESPA‑01…05 en Arduino‑ESP32 (DevKitC e IM‑V2) y STA‑01…04 en STM32duino, selector de framework en la lección y en Proyectos → Código, STM32duino en Renode | ✅ |
| 23 | Piezas y labs‑proyecto (0.23.0): servo, HC‑SR04, teclado 4×4, tira WS2812B, motor CC, LDR, zumbadores y relé con ficha, modelo en sim‑core y «Pruébalo»; las piezas en Proyectos (divisor, corriente, alimentación); ESP‑NOW en la red IoT, el bloque `firmlab-espnow` e IOT‑09; seis labs‑proyecto OBJ‑01…06 | ✅ |
| 24 | Universidad y Colegio (0.24.0): dos pestañas y la sección fija por curso; Colegio con diez proyectos en el Uno (avr8js, sin red), «Crea el tuyo», piezas, glosario, «Para docentes» con planificación, rúbricas y modo docente; PhD Radrigan con reglas de Colegio en código y su propio corpus | ✅ |
| 25 | Modelos 3D del Uno y la Zero 2 W (0.25.0): el Uno desde el diseño oficial de Arduino (CC BY‑SA 4.0) con KiCad 10 y su librería 3D, la Zero 2 W con modelo propio (MIT) del plano oficial, ambos con versión liviana; «← Todas las placas» y miga de pan en las páginas de detalle | ✅ |
| 26 | Conexiones y esquemáticos (0.26.0): un netlist como única fuente de verdad; conectar por bus con pines válidos y protección automática (la tarea de referencia pasa de 26 acciones a 10, o a 6 con plantillas, sin errores); esquemático con símbolos propios, rótulo y métricas de calidad, `kicad-cli sch erc` sin errores en 22 de 22 hojas; mover, ordenar, deshacer y selección sincronizada; «Conexión» en 33 labs con «Abrir como proyecto»; Colegio con conexión guiada y «Ver esquema» | ✅ |
| 27 | I²C y SPI emulados (0.27.0 y 0.27.1): servidor de dispositivos con los modelos de sim-core y tiempo virtual; I²C en QEMU con SEN‑01…05 y ESPA‑04 enteros y la comparativa de tres vías; SPI en QEMU con la pantalla ST7789 en un lienzo, el RC522 con tarjetas virtuales (R1…R8) y el MCP3008; RC522 y MCP3008 en el catálogo. Parte B (0.27.1): la NUCLEO en Renode con `FirmLabI2C.cs` y `FirmLabSPI.cs` sobre el mismo servidor; STA‑04 corre (faltaba el DWT) y el lab nuevo STA‑05 (MCP3008) | ✅ |
| 28 | Un circuito, dos presentaciones (0.28.0): Colegio arma en un banco 3D (el Uno y una protoboard a escala, piezas que calzan, cables de dos clics, la simulación viva en el 3D, avisos con «¿Qué pasaría en la realidad?», montaje guiado y vista 2D); Universidad ve el esquemático con «Así se verá armado»; 22 modelos 3D propios hechos con Blender en el taller (28A) | ✅ |
| Línea T | Tiempo, movimiento y comunicaciones (sin publicar): línea de tiempo con pausa, ritmo y vuelta atrás en los cuatro motores; actuadores que se mueven en 3D; UART con velocidad, errores y enlaces entre placas; radio con distancia; diagnósticos por reglas; baterías y los sistemas SYS‑01…13 y FOC‑01; COL‑11…14; labs UNO‑06, UNO‑07, OBJ‑07, ST‑27, IOT‑10, IOT‑11, y BUS‑01 y BUS‑02 (RS‑485 y CAN, didácticos) | ✅ salvo la evaluación del tutor de Universidad antes y después (T5.5), pendiente |
| 28.1 | Pulido (0.28.1): avisos sin falsos positivos (resistencia del LED de cualquier lado, piezas sin polaridad, LED al revés); bandas de color desde el valor, + y − en el LED, andamiaje por proyecto, «Siguiente paso», «Ármalo por mí» ocultable, un cable por LED, pistas con un toque, regla del sensor; portada en `#/`; instalación paso a paso en el README (Linux probado en Ubuntu 24.04); limpieza del repo público e integración continua en GitHub. Videos (0.28.2): ocho videos de demostración con subtítulos es/en; el banco 3D ya no pasa a 2D por un hover lento. 0.28.3: cuatro videos de los labs de Universidad, narrados en inglés (Kokoro, local) y en 1080p; piezas propias desde la plataforma (`#/parts/new`, `/api/user-parts`): se conectan, se revisan y se dibujan, sin simulación. 0.28.4: la portada explica la plataforma (diagrama, qué se puede hacer, recursos) y los videos se ven en YouTube, con la copia local sin internet | ✅ |

## Cifras

Las cuenta `make figures`; no se escriben a mano. `make check` falla si las del contenido quedaron viejas.

<!-- cifras: las escribe `make figures` -->

| Qué | Cuánto |
|---|---|
| Placas | 6: Arduino Uno R3, ESP32-S3-DevKitC-1 v1.0 (N16R8), IM-V2, NUCLEO-G474RE (MB1367), Raspberry Pi 5, Raspberry Pi Zero 2 W |
| Labs | 116 distintos, 14 de ellos de Colegio; 57 escritos paso a paso |
| Bloques | 22: 6 en Python, 15 en C para ESP‑IDF, 1 de configuración |
| Piezas del catálogo | 32 |
| Protocolos | 14 fichas |
| Modelos de sensor | 18: 6 medidos en una placa real, 12 sintéticos |
| Pruebas | `make check`: pack-schema 330, sim-core 389, content-tools 11, web 1380; `make api-test`: 2459; `make runner-test`: 106 |
| Build de la web | 151 MB (`apps/web/dist`, con Pyodide y NumPy) |

<!-- /cifras -->

Los labs ESPA‑01…06 también corren en la IM‑V2, y los de Raspberry Pi son los mismos en las dos. Las pruebas del
runner se cuentan con Docker; en un *worktree* nuevo se omiten 2, que piden librerías o un build previo.
`make variants` y `make blocks-test` se corren aparte. Todo el texto está en inglés y español.

## Cómo se comprueba cada cambio

- `make check` (tipos, lint y pruebas) en cada commit, y `make build`.
- Los lectores de archivos y de líneas (protocolo, proyectos, avance, kits de placa, UART y CAN) se prueban
  con entradas generadas desde una semilla: unas 4000 por módulo en `make check`, y con `FUZZ_CASES=100000`
  delante de `vitest run src/generated.test.ts` (y los otros `*.generated.test.ts`) la corrida larga.
- `make api-test` contra KiCad real; `make blocks-build` y `make blocks-test` para los bloques.
- Un recorrido en Chromium a 1280 y 390 px de las páginas tocadas: sin errores de consola y sin
  scroll horizontal.

## Lo que no está comprobado

- **Placas reales:** ningún bloque de la Etapa 16 corrió en hardware. Compilan, los drivers leen
  bien contra modelos de los sensores en el emulador del Uno y en la Pi del navegador, y los
  bloques Python pasan pytest con paho y bleak falsos.
- Los `CMakeLists.txt` de los bloques con `idf.py` (se compilaron con la toolchain de PlatformIO).
- El suscriptor con paho real contra Mosquitto (el broker sí se probó con `mosquitto_pub`/`sub`).
- I²C y SPI en QEMU y Renode corren desde la Etapa 27 con los modelos de sim-core. La microSD
  (SEN‑06) y el DMA de SPI, solo en QEMU. Faltan el DMA de I²C, el de SPI en Renode y la IRQ del RC522 en la NUCLEO.
- Los labs SEN‑01…05 se compararon con la IM‑V2 en la Etapa 21, y con QEMU en la 27
  ([fidelidad.md](fidelidad.md)). Las correcciones de la 21.5 no se volvieron a grabar en la placa.
- El medidor de consumo solo cubre el Uno y los labs SEN en el navegador; QEMU, Renode y las Pi no
  le mandan datos.
- La «Calidad 3D» se midió solo con render por software; en una GPU real no se midió el FPS.
- El código generado de los proyectos compila (ESP-IDF 5.5.5, PlatformIO, `py_compile`) y el de la
  Pi corre en la Pi del navegador, pero no se probó en placas reales. El código ESP-IDF no se
  compila desde la web: el servidor no trae ESP-IDF.
- El montaje en 3D con el modelo liviano de la IM‑V2 dibuja a 5–8 cuadros por segundo por software
  (la meta era 10; la Pi 5 llega a 13–15). Las placas dibujadas en código (ESP32‑S3, NUCLEO)
  aparecen en el montaje como una placa simple con sus conectores.
- **Variantes de la Etapa 22 (➕):** ESPA‑01…05 y STA‑01…04 compilan y, salvo ESPA‑05 (Wi‑Fi y
  MQTT: QEMU no tiene la radio), corren en el emulador; STA‑04 y ESPA‑04 (BME688 por Wire), desde la
  Etapa 27. Ninguna se probó en una placa real. ESP‑25 (handbook) no compila con ESP‑IDF 5.5.5.
- **Piezas y labs‑proyecto (Etapa 23):** las nueve piezas y OBJ‑01…06 corren en el emulador del Uno;
  en la ESP32, la IM‑V2 y la NUCLEO solo se compilaron. Nada se probó con piezas reales. ESP‑NOW se
  simula en la red de la página y compila (pioarduino e `idf.py`), pero ningún emulador del curso
  tiene la radio. La dirección 0x44 del FXL6408 de la IM‑V2 en OBJ‑06 está por confirmar.
- **Modelos 3D de la Etapa 25:** el Uno y la Zero 2 W nuevos, en calidad alta y con render por
  software, dibujan a 0,6 y 1,1 cuadros por segundo (la Pi 5 y la IM‑V2 están igual); en calidad
  básica, la que se elige sin GPU, a 4,9 y 8,5. Con GPU no se midió. En la Zero, la posición del
  LED, de los pasivos y de los chips chicos es aproximada (el plano oficial solo acota la placa, los
  agujeros y los conectores); el header soldado no se modeló.
- **Línea T:** nada se comparó con piezas ni radios reales. Las piezas nuevas solo se compilaron en la
  ESP32, la NUCLEO y la Pi, salvo el motor, que corre en QEMU. La NUCLEO y la ESP32 se
  enlazan por UART con otra placa, pero no por I²C ni SPI. Los labs de sistemas corren en el Uno; SYS‑02, SYS‑03, SYS‑07 y
  SYS‑08 también en la ESP32, SYS‑07 y SYS‑08 en la NUCLEO, y SYS‑08 en la Pi 5. RS‑485 y CAN son simuladores didácticos. El kit LiPo y el portapilas esperan
  la revisión de un docente. La evaluación del tutor de
  Universidad se repitió después de T5 (0.28.4 contra esta versión, tres rondas con GPU): 0 soluciones de lab,
  0 fugas y, con las explicaciones corregidas, 14 de 14 en los casos de diagnóstico.
- **Para la Etapa 34 (instrumentos):** la línea de tiempo (`packages/sim-core/src/timeline.ts`) guarda los
  flancos de cada pin con su instante simulado, y es la base para un osciloscopio y un analizador lógico.
- Pyodide sin JSPI (Safari) solo se probó con el aviso; Safari, macOS y Windows no se probaron.
- En la Etapa 24 no se corrieron las evaluaciones del tutor de Universidad (30 y 173 casos); la línea T sí.
  La de Colegio (`make assistant-eval-colegio`, 26 casos) sí, con qwen3.5:9b en CPU y sin Internet:
  26/26 (la primera pasada dio 25/26 y llevó a afinar el filtro de salida de seguridad).
- **Colegio (Etapa 24):** los diez proyectos corren en el Uno del navegador y sus soluciones compilan;
  nada se probó con piezas reales ni con estudiantes. La planificación, las rúbricas y los tiempos de
  45 y 90 minutos son una propuesta que debe revisar el equipo docente. El espacio de alineación
  curricular está vacío a propósito. El modo docente esconde las soluciones, no las protege.
- En Lite, la guía no pregunta por la salud de los servicios porque el lanzador le dice que no hay. Si
  `apps/web/dist` se sirve con otro servidor de archivos sin API, la consola sí muestra esos errores.
- Algunas secciones de hojas de datos y normas quedaron marcadas «to be checked».

## Decisiones del dueño pendientes

Resueltas: QEMU con I²C (y SPI) se hizo en la Etapa 27; la IM‑V2 entró como placa de FirmLab (PR #2); los modelos 3D de las seis placas se
renovaron (Etapa 19); la ESP32 y la NUCLEO siguen dibujadas en código; la luz nueva del visor se usa
solo donde el equipo la soporta.

1. Nivel 2 de la Pi (QEMU raspi3b).
2. Licencia del dibujo del avatar de PhD Radrigan.
3. Canal, numeración y notas para publicar una versión.
4. Los 6 modelos de sensor medidos tienen veredicto «pobre» con D2. En reposo, el error medio
   compara el cambio del ambiente entre dos sesiones con el ruido de corto plazo; el ruido del
   BMI270 y del BMM350 coincide con el real. Hay una propuesta para decidir cómo validar el error
   medio en capturas en reposo, sin cambiar D2 por ahora.
5. Si el autor de Nebula Edge elige una licencia para su código, anotarla en `THIRD_PARTY_NOTICES.md`.

## Ramas

Cada etapa se hizo en su rama sobre la anterior. Desde la Etapa 19, `main` en GitHub tiene todo en
una sola versión (0.19.0, y desde la Etapa 20 la 0.20.0); la rama `consolidacion` queda como referencia de esa etapa.
