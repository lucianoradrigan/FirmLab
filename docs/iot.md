# Proyectos IoT y red simulada (Etapa 16)

Un proyecto de integración (Labs → Proyectos) puede tener una **red IoT**: los nodos que hablan por la red y los enlaces entre ellos, con los parámetros que reciben los bloques de `packs/blocks` ([bloques.md](bloques.md)). La red se comprueba antes de correr nada y se simula en el navegador.

## El modelo (`apps/web/src/domain/iot.ts`)

| Pieza | Qué guarda |
|---|---|
| Nodo | `board` (una placa de `packs/boards`, o `virtual-broker`), `role` (`sensor`, `gateway`, `broker`), `name` (el client id MQTT y el `node` de la telemetría) y los `blocks` agregados |
| Enlace | `from` → `to`, `protocol` (`mqtt`, `udp`, `tcp`, `ble`), `format` (`protobuf`, `json`, `csv`) e `intervalMs`; MQTT: `broker`, `topic`, `filter` del suscriptor, `qos` (0/1), `retain`; UDP/TCP: `port` (5005 y 5006 por defecto, los del bloque `udp-tcp-receiver`); BLE: `service` y `characteristic` (los del bloque `firmlab-ble-config`) |

Hay **un nodo por placa física**: dos ESP32‑S3 son dos nodos del mismo tipo de placa. La lista `boards` del proyecto sigue diciendo qué tipos de placa usa (cableado, piezas, código).

`checkIot()` es puro y avisa de: enlaces a nodos que no existen o de un nodo a sí mismo, MQTT sin broker o con el broker como extremo, tópico con comodines, filtro inválido o que no calza con el tópico (las reglas de MQTT 3.1.1 §4.7, las mismas de `firmlab_mqtt_topic.c`), puerto fuera de 1–65535, UUID BLE que no son de 128 bits, CSV por BLE, intervalos bajo 100 ms, nombres repetidos (el broker desconectaría a uno), sensores que no envían, gateways que no reciben y brokers sin uso.

### Migración del esquema 1 al 2

Los proyectos guardados antes de la Etapa 16 no tienen `schema`. `migrateProject()` los pasa al esquema 2 al leerlos: si tenían un enlace `wifi-mqtt`, crea una red con un nodo por placa (una `raspberry-pi*` es gateway, el resto sensores), el broker virtual y un enlace MQTT del sensor al gateway en `firmlab/<nodo>/telemetria`. No borra nada (cables, piezas, código e historial quedan). Es idempotente y tiene pruebas (`integration.test.ts`).

## La red simulada (`apps/web/src/domain/iot-sim.ts`)

Corre en la página, con un reloj virtual que la página avanza (×1, ×5 o ×20) y una semilla, así una prueba se repite exacta.

| Qué | Cómo se simula |
|---|---|
| Nodos sensores ESP32 | **Modelos de comportamiento**, no firmware emulado: cada `intervalMs` envían una `Telemetry` (en protobuf, con el códec TS que da los bytes de oro de los bloques C y Python) con `seq` numerado y una temperatura de onda lenta. La página lo dice junto a cada nodo |
| Broker MQTT | Suscripciones con `+` y `#`, una copia por suscriptor, QoS efectivo = mín(publicación, suscripción), mensajes retenidos que recibe quien vuelve |
| QoS 0 | Se pierde con la tasa de pérdida del enlace o si está caído |
| QoS 1 | Se reenvía tras 1 s sin acuse hasta que llega; con el enlace caído queda retenido y llega en orden al volver |
| UDP | Pierde lo que pierde el enlace |
| TCP | Retransmite un segmento perdido; los que llegan antes que él esperan en el receptor, así que el programa siempre lee en orden (el registro dice a cuál esperan). Lo enviado con la conexión caída se pierde, y con ello lo que esperaba detrás |
| BLE | La pérdida **atrasa**: la capa de enlace envía otra vez el paquete en el siguiente evento de conexión (50 ms, valor ilustrativo) y el registro lo muestra. Solo el enlace caído pierde la configuración o su acuse |
| Configuración | Gateway → sensor con versión e intervalo: el nodo la aplica, cambia su intervalo y responde un `ConfigAck` con la misma versión |
| Controles | Por enlace: pérdida (0–50 %), latencia (0–2000 ms) y caído |
| Salida | Registro de mensajes (enviado, entregado, perdido, reintento, retenido, en espera, caída, configuración, acuse), contadores por enlace y el gráfico de temperatura por nodo del último minuto (un hueco = mensajes perdidos) |

Un enlace **manual**, el de siempre, no modela ancho de banda ni colisiones. Ninguno modela la asociación Wi‑Fi ni la energía: las cifras enseñan, no son mediciones.

### Enlaces por distancia y mapa de radio (Línea T, etapa T4)

Cada enlace elige sus pérdidas: **Manual** (los controles de arriba; así abre todo proyecto guardado, con los mismos resultados) o **Por distancia**. Con uno por distancia aparece el **mapa de radio**: las estaciones en metros (se arrastran, se mueven con las flechas o con sus coordenadas), el entorno, y por tramo el RSSI, el margen y las tramas que se pierden.

| Qué | Cómo se calcula |
|---|---|
| Señal | Pérdida log‑distancia: el primer metro en espacio libre, `10·n·log₁₀(d)`, una pérdida extra y una sombra normal, fija para el par mientras nadie se mueva (`packages/sim-core/src/rf/channel.ts`) |
| Radios | Potencia, sensibilidad y PER de referencia de la hoja de datos (ESP32‑S3 v2.2, RFM95W V1.0). El explorador muestra cada cita y dice cuáles normas no se abrieron («por verificar») |
| Curva de PER | Pasa por el punto de la hoja de datos; su pendiente (1 dB) es **ilustrativa**. Un paquete corto gana como mucho 3 dB, también ilustrativo |
| Aire compartido | Cada trama ocupa el canal su tiempo. Wi‑Fi y ESP‑NOW escuchan antes de hablar y esperan un número aleatorio de ranuras; dos tramas a la vez chocan, salvo que una llegue 10 dB más fuerte. Dos nodos que no se oyen no se esperan (`rf/medium.ts`) |
| Reintentos de la radio | Hasta 7, en milisegundos, sin que el programa se entere. El registro los distingue de los de MQTT QoS 1 y TCP, que llegan un segundo después |
| Wi‑Fi | Dos tramos por el punto de acceso. El broker del navegador cuelga de él por cable |
| BLE | Un intento por evento de conexión; tras 1 s sin acuse (ilustrativo) se da por perdido. No choca con el Wi‑Fi |
| Motivo de cada pérdida | Uno: señal, colisión, cola llena, otro canal, tamaño o enlace caído |

No se modela: el acuse que se pierde, el cambio automático de velocidad, el eco por varios caminos ni la interferencia entre canales vecinos.

El **explorador** calcula cualquier radio a cualquier distancia, LoRa entre ellas (tiempo en el aire por SF, ancho de banda y tasa de código). LoRa no es un enlace de los proyectos, y FirmLab nunca transmite. Junto a él hay cinco **escenarios** con semilla fija (`domain/iot-scenarios.ts`): línea de vista corta, interior con muros, nodo oculto, canal saturado y LoRa a larga distancia. No tocan el proyecto.

### ESP‑NOW (Etapa 23.5)

Un enlace `espnow` va de una ESP32 a otra sin router ni broker. Cada nodo tiene un **canal** (1 por
defecto) y una **MAC ficticia** que FirmLab inventa (`02:00:00:00:00:0N`, localmente administrada:
nunca la de una placa real); el enlace nombra su **par** o la difusión `FF:FF:FF:FF:FF:FF`.

| Qué | Cómo se simula |
|---|---|
| Tamaño | Más de 250 bytes (ESP‑NOW v1.0) se pierde, con el motivo «tamaño» |
| Canal | Si los dos nodos no están en el mismo canal, se pierde con el motivo «canal»; la red avisa antes de correr |
| Envío | Cada envío produce el *send callback*: éxito si el par lo recibió (en difusión, siempre éxito, como en la placa) |
| Difusión | Le llega a toda otra ESP32 del mismo canal; se registra, pero no se grafica dos veces |
| Placas | Solo ESP32‑S3 DevKitC‑1 e IM‑V2; otra placa en un enlace ESP‑NOW es un error de la red |

La guía «Par ESP‑NOW» arma un proyecto con la IM‑V2 como sensor y la DevKitC‑1 como pantalla. En
firmware: el bloque `firmlab-espnow` (ESP‑IDF 5.5.5, `packs/blocks/firmlab-espnow`) y el lab
ESPA‑06 (Arduino‑ESP32). Los dos ponen la MAC ficticia con `esp_wifi_set_mac` antes de arrancar.

## Python en el navegador: `paho.mqtt.client` falso

La Pi del navegador (Pyodide) trae un sustituto de paho‑mqtt 2.x (`apps/web/src/features/emulator/pi/python/paho/mqtt/client.py`): `Client` con `CallbackAPIVersion.VERSION2`, `connect`, `subscribe` con `+` y `#`, `publish` con QoS 0/1 y retain, última voluntad, `loop_start`/`loop`/`loop_forever`, `topic_matches_sub`. Como el navegador no tiene sockets, el broker vive **dentro del proceso de Python**: todos los clientes del programa lo comparten, nombren el host que nombren. Los bloques `mqtt-telemetry-sub`, `telemetry-codec` y `telemetry-store` corren sin cambios contra él (prueba en `pi-engine.test.ts`). Todavía no está unido a la red simulada de la página.

## Con placas reales: Mosquitto en Docker

```sh
make mqtt-up      # Mosquitto 2.0.20 del bloque mosquitto-broker, en el 1883 de este computador
make mqtt-check   # publica y recibe un mensaje retenido dentro del contenedor
make mqtt-down
```

Las ESP32 se conectan a `mqtt://<IP de este computador o de la Pi>:1883`. El lab IOT‑08 («Red de sensores») arma la red real paso a paso.

## Los labs

- **Sensores** (ESP32‑S3): SEN‑01 escaneo I²C, SEN‑02 BME688, SEN‑03 BMI270 (relacionado con `05_bmi270_mqtt`), SEN‑04 brújula BMM350, SEN‑05 chip select por FXL6408 y su costo para el SPI, SEN‑06 registro CSV en microSD. En la Pi: **RPI‑BME**, el BME688 desde Python, que corre en el navegador con comprobación automática.
- **IoT** (ESP32‑S3 + Pi): IOT‑01 Wi‑Fi con reconexión, IOT‑02 MQTT, IOT‑03 protobuf contra JSON, IOT‑04 UDP contra TCP, IOT‑05 configuración por BLE, IOT‑06 cambio en caliente con versión y acuse, IOT‑07 deep sleep y energía, IOT‑08 red de sensores (crea el proyecto listo: 2 ESP32 + Pi + broker virtual), IOT‑09 ESP‑NOW sin router (dos ESP32, acuse, canal, difusión y el límite de 250 bytes).

La pestaña de código de cada lab muestra el bloque mismo (entorno `BLK-<id>`, armado por `apps/web/tools/firmware/handbook.ts` desde `packs/blocks`, sin copiarlo). Las cifras de las notas de IOT‑03, IOT‑04 e IOT‑07 son resúmenes de mediciones piloto de la placa de origen y dicen que aún no hay autorización para publicarlas.

## El tutor

`describeProject()` agrega la red (nodos, roles, bloques, tópicos, filtros, QoS, puertos, UUID, formato e intervalo) y los avisos de `checkIot()` a lo que ve el tutor del proyecto abierto.
