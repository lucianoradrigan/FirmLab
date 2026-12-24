# Protocolos de comunicación

Las fichas de los protocolos que hablan los bloques (`packs/protocols/<id>/protocol.json`). Las
ves en **Labs › Protocolos** (`#/lessons/protocols`), en la sección «Protocolos de comunicación»
de la entrada de Labs, debajo de los sensores del catálogo, y desde cada enlace de un proyecto IoT
(«Sobre MQTT · Sobre protobuf»).

| Capa | Protocolos | Bloques |
|---|---|---|
| Bus hacia los sensores | I²C, SPI | `firmlab-i2c`, los drivers de sensores, `bme688-smbus`, `firmlab-sdcard` |
| Bus entre placas | UART, RS‑485, CAN | ninguno todavía: las fichas citan el capítulo USART0 del ATmega328P, la guía SLLA272D de TI con Modbus RTU, y CAN 2.0 de Bosch |
| Radio | Wi‑Fi (estación), BLE GATT | `firmlab-wifi`, `firmlab-ble-config`, `ble-config-client` |
| Transporte | UDP, TCP | `firmlab-udp`, `firmlab-tcp`, `udp-tcp-receiver` |
| Aplicación | MQTT 3.1.1 | `firmlab-mqtt`, `mqtt-telemetry-sub`, `mosquitto-broker` |
| Formato | Protocol Buffers, JSON, CSV | `telemetry-proto`, `telemetry-codec`, `firmlab-sdcard` |

## Qué tiene una ficha

- Nombre y resumen en inglés y español, y la capa.
- **Datos** con su valor (cabecera, velocidades, puertos) y **de dónde salen**: la norma o
  documento (RFC, OASIS, Bluetooth SIG, NXP UM10204, SD Association, ESP‑IDF, protobuf.dev) y la
  sección. Las secciones que no se pudieron confirmar sin bajar el documento dicen «to be checked».
- **Lo que hay que entender** y **errores típicos**.
- **En el curso:** los labs que lo usan, los bloques que lo implementan y dónde se puede probar
  (red simulada del navegador, Pi en Pyodide, emulador del Uno, prueba en el computador, pytest).
- Un enlace al bloque del atlas del chip (`chipBlock`) solo si el chip de la placa activa lo
  tiene: el Uno no muestra el de Wi‑Fi, pero sí el de SPI.

Los tamaños de mensaje salen del códec del curso con el mensaje de oro de
`packs/blocks/telemetry-proto/test/golden.txt`: 48 bytes en protobuf, 182 en JSON compacto y 58
en una fila CSV. Las cifras piloto de `mediciones` del repositorio de origen están en las notas de IOT‑03, IOT‑04
e IOT‑07, no en las fichas.

## Agregar un protocolo

1. Crea `packs/protocols/<id>/protocol.json` con `"$schema": "../../../packages/pack-schema/schema/protocol.schema.json"`.
2. Los bloques, protocolos relacionados y el `chipBlock` que nombres tienen que existir; los labs,
   también. Lo comprueban `packages/pack-schema/src/packs.test.ts` y
   `apps/web/src/features/protocols/protocols.test.tsx`.
3. Si es un protocolo o formato nuevo de los enlaces IoT (`domain/iot.ts`), su id tiene que ser
   el mismo, para que «Sobre …» lleve a su ficha.
4. Regenera el catálogo de rutas del tutor:
   `UPDATE_ROUTE_CATALOG=1 pnpm vitest run src/app/route-catalog.test.ts` (en `apps/web`).
