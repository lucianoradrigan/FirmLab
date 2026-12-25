# Bloques: código reutilizable de sensores e IoT (Etapa 16)

Un **bloque** es una pieza de código chica, aislada y comentada para enseñar: un componente de ESP‑IDF en C, un módulo de Python para la Raspberry Pi, o un archivo de configuración. Vive en `packs/blocks/<id>/` con un `block.json` que lo describe.

## Por qué `packs/blocks/`

Los packs (`packs/boards`, `packs/components`, `packs/courses`…) son datos que la plataforma lee y que se validan con `packages/pack-schema`. Un bloque es lo mismo: código más un manifiesto que la web muestra en la biblioteca, que un proyecto agrega a una placa y que las pruebas recorren. Ponerlo en `labs/` lo ataría a un lab; en `apps/runner` lo ataría al servidor. En `packs/blocks/` lo usan los labs guiados, los proyectos IoT y el tutor por igual.

## Qué trae cada bloque

| Archivo | Qué es |
|---|---|
| `block.json` | El manifiesto (esquema `packages/pack-schema/src/block.ts`, JSON Schema en `schema/block.schema.json`) |
| `include/*.h`, `*.c`, `CMakeLists.txt` | Bloques C: un componente de ESP‑IDF (`idf_component_register`, con `REQUIRES` de los bloques que usa) |
| `*.py`, `test_*.py` | Bloques Python: el módulo y sus pruebas con pytest |
| `example/` | El programa más chico que lo usa (C) |
| `test/` | Pruebas que corren en el computador (C portable) y vectores de oro |

Lo que el manifiesto declara:

- **Pines como parámetros.** Ningún bloque fija un pin: `pins` dice qué parámetro recibe cada uno y qué necesita de la placa (`i2c-sda`, `spi-sck`, `gpio-out`…), con las mismas reglas de cableado de la Etapa 13. Los pines del ejemplo están en `example/board_pins.h`.
- **Dependencias con versión exacta**: componentes de ESP‑IDF 5.5.5, paquetes de PyPI, imágenes. Las de PyPI marcadas `optional` (paho‑mqtt, bleak, smbus2) solo hacen falta en la Pi real: las pruebas y el navegador usan dobles con la misma forma.
- **Bloques que usa** (`blocks`), y los que solo usa su ejemplo (`exampleBlocks`, por ejemplo el Wi‑Fi antes del MQTT). Son las únicas dependencias cruzadas permitidas, y sin ciclos.
- **Procedencia y licencia** (`provenance`). Ver más abajo.
- **Dónde se puede probar** (`simulation.engines`) y **cómo se comprueba** (`test`).

## La biblioteca

| Bloque | Lenguaje | Qué hace | Se comprueba con |
|---|---|---|---|
| `firmlab-i2c` | C | Bus I²C maestro, escaneo y la interfaz portable `sensor_bus_t` | compilación ESP32‑S3 |
| `bme688` | C | Temperatura, presión, humedad y gas, con la compensación entera de la hoja de datos | compilación ESP32‑S3 |
| `bmi270` | C | Sube el archivo de configuración de Bosch, comprueba INTERNAL_STATUS, lee aceleración y giro | compilación ESP32‑S3 |
| `bmm350` | C | Magnetómetro con calibración OTP; el ejemplo es una brújula | compilación ESP32‑S3 |
| `fxl6408` | C | Expansor de 8 E/S por I²C (el chip select de la SD detrás de I²C) | compilación ESP32‑S3 |
| `firmlab-sdcard` | C | microSD por SPI (CS por GPIO o por expansor) y registro CSV | compilación ESP32‑S3; SEN‑06 entero en QEMU con una tarjeta virtual |
| `firmlab-nvs-config` | C | Configuración del nodo en la NVS, con versión y tamaño | compilación ESP32‑S3 |
| `firmlab-wifi` | C | Estación Wi‑Fi WPA2 con reconexión y espera creciente | compilación ESP32‑S3 |
| `firmlab-mqtt` | C | Cliente MQTT: QoS 0/1, retain, última voluntad, suscripciones que sobreviven a la reconexión | compilación + prueba en el computador (comodines) |
| `firmlab-udp` | C | Datagramas UDP con número de secuencia | compilación ESP32‑S3 |
| `firmlab-tcp` | C | TCP con marco de largo (2 bytes big‑endian) y reconexión | compilación ESP32‑S3 |
| `firmlab-ble-config` | C | Servidor GATT (NimBLE): escribir la configuración, notificar el acuse | compilación ESP32‑S3 |
| `telemetry-proto` | C | `telemetry.proto` y un códec protobuf escrito a mano | compilación + prueba en el computador (vectores de oro) |
| `firmlab-deep-sleep` | C | Deep sleep por tiempo o pin, ciclo y tiempo dormido según el RTC | compilación ESP32‑S3 |
| `telemetry-codec` | Python | El mismo códec en Python puro, y el contador de pérdidas | pytest (vectores de oro) |
| `mqtt-telemetry-sub` | Python | Suscriptor paho: decodifica, cuenta pérdidas, guarda, publica configuración retenida | pytest con un cliente falso |
| `udp-tcp-receiver` | Python | Servidores asyncio UDP y TCP con un decodificador de marcos sans‑IO | pytest, en loopback |
| `ble-config-client` | Python | Cliente bleak: notificación, escritura con respuesta y acuse por versión | pytest con un nodo falso |
| `telemetry-store` | Python | SQLite en modo WAL: telemetría, acuses, series y pérdidas por nodo | pytest |
| `bme688-smbus` | Python | El driver del BME688 para la Pi, con las mismas cuentas enteras que el de C | pytest contra las fórmulas en coma flotante |
| `mosquitto-broker` | config | `mosquitto.conf` comentado y `compose.yaml` para las placas reales | pytest |

## Comprobarlos

```sh
make blocks-test                  # C portable con gcc + pytest de los bloques Python (segundos)
make blocks-build                 # compila los 14 bloques ESP-IDF (unos 20 s cada uno)
make blocks-build BLOCKS="bme688 firmlab-mqtt"
```

`make blocks-build` usa la toolchain que ya tiene FirmLab (pioarduino 55.03.312‑1: Arduino‑ESP32 3.3.12 sobre ESP‑IDF 5.5.5, en `.cache/platformio`), sin red, en la imagen `firmlab/build-worker`. `tools/blocks/esp32_project.py` arma en `.cache/blocks-build/<id>/` un proyecto con el bloque, sus dependencias y su ejemplo, y compila con `-Wall -Wextra`. Cada bloque trae además su `CMakeLists.txt` de componente ESP‑IDF para usarlo con `idf.py`; esa vía no se verificó (no hay ESP‑IDF suelto en las imágenes).

Los cuatro drivers de sensores se comprueban además **contra los modelos de sim-core**, sin placa:

- en el Uno, con la prueba de oro (`make uno-gold`);
- desde la Etapa 17.5, compilados a WebAssembly: `make wasm-drivers` regenera `packages/sim-core/fixtures/wasm/` y su `manifest.json`, y `drivers.test.ts` los corre (ver [emulacion.md](emulacion.md#los-drivers-de-la-esp32-en-el-navegador-etapa-175)). Si cambias un driver, corre `make wasm-drivers`: una prueba compara el SHA‑256 de las fuentes con el del manifiesto.

`packages/pack-schema` (en `make check`) valida cada `block.json`: que el id sea la carpeta, que existan los archivos, el ejemplo, la prueba, las placas, los sensores del catálogo y los bloques que nombra; que el `CMakeLists.txt` pida esos bloques; que no haya ciclos; y que ningún nombre visible diga el nombre del proyecto de origen.

## Dónde se usan

- **Labs guiados** (Etapa 16.4–16.5): un lab por bloque en los temas «Sensores» e «IoT», más RPI‑BME en la Pi ([iot.md](iot.md#los-labs)). La pestaña de código muestra el bloque tal cual: `collectBlocks()` (`apps/web/tools/firmware/handbook.ts`) arma un entorno `BLK-<id>` por bloque; el ejemplo de un bloque Python queda como `main.py`, que es lo que la Pi del navegador ejecuta.
- **ESP32 en el navegador** (Etapa 17.5): SEN‑01…05 corren el driver del bloque y el `main.c` del lab en WebAssembly, contra los sensores del bus. El alumno puede editar el `main.c` (lo compila el runner) y comprobarlo con el patrón del lab. Los datos del sensor pueden venir del deslizador o de un modelo de sensor ([modelos-de-sensor.md](modelos-de-sensor.md)).
- **Proyectos IoT** (Etapa 16.6): cada nodo de la red de un proyecto lista los bloques que corre; «Agregar un bloque» ofrece los escritos para su placa (`platform/block-registry.ts`).
- **Mosquitto**: `make mqtt-up`, `make mqtt-check`, `make mqtt-down`.
- **Protocolos** ([protocolos.md](protocolos.md)): cada ficha de `packs/protocols` nombra los bloques que hablan ese protocolo; una prueba exige que todo bloque de red o de bus aparezca en alguna.

## Decisiones de diseño

- **Drivers portables.** Los drivers de sensores (`bme688`, `bmi270`, `bmm350`, `fxl6408`) no llaman a ESP‑IDF: reciben un `sensor_bus_t` (leer, escribir, esperar) y guardan su estado en un struct. Así el mismo `.c` corre en la ESP32‑S3, en el Arduino Uno y en un emulador contra el modelo del sensor, y usan enteros de tamaño explícito para el AVR.
- **protobuf a mano.** Ninguna imagen del proyecto trae `protoc` ni el paquete `protobuf`. El códec cubre solo lo que usa `telemetry.proto` y da los mismos bytes que `protoc`: C y Python se comprueban contra `telemetry-proto/test/golden.txt`. Los labs enseñan igual a generar con `protoc`.
- **NimBLE.** El servidor GATT usa NimBLE, el stack que trae la toolchain (el original usaba Bluedroid).
- **Sin credenciales.** Los ejemplos de red leen la red de `example/net_config.h`, con valores de ejemplo y el aviso de no subirlo a git.

## Procedencia

La mayoría de los bloques se reescribieron a partir de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio. Cada archivo fuente lo dice en su cabecera y cada `block.json` lo declara con su autor y `"status": "ok"`: el autor autorizó publicarlos en FirmLab (`THIRD_PARTY_NOTICES.md`, §5). El archivo de configuración del BMI270 es de Bosch Sensortec (BSD‑3‑Clause, v2.113.0) y va con su aviso.
