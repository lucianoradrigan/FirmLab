# Compilación y emulación real (Etapa 6)

Cada widget de lab que lo admite tiene dos modos, y la etiqueta siempre está visible:

- **Simulado.** La lógica del lab reescrita en TS. Es instantánea, funciona sin servidor y dibuja el interior: el buffer circular, la forma de onda.
- **Emulado.** El alumno edita el código C/C++ del lab, el **runner** lo compila para el chip real y lo ejecuta en QEMU (ESP32‑S3) o en Renode (STM32G474). La web muestra el monitor serie, los pines que maneja el firmware y los botones de la placa. Es el mismo binario que se grabaría: se puede descargar.

```
make web           # guía (5180) + API de KiCad (8000) + runner (8001)
make runner        # solo el runner
make runner-test   # tests del runner; RUNNER_DOCKER_TESTS=1 compila y emula de verdad
make stm32 LAB=ST-26   # compila un lab ST-2x del handbook a mano (sin el runner)
```

Las imágenes que usa se crean con `make images`: `firmlab/runner`, `build-worker`, `emulator-qemu-edu`, `emulator-renode` y, desde la Etapa 17.5, `wasm-worker` (wasi‑sdk, para los drivers de la ESP32 en el navegador). Si falta alguna, el modo emulado dice cuál.

## Qué se puede compilar y emular hoy

| Placa | Labs | Toolchain | Emulador | Qué se ve |
|---|---|---|---|---|
| ESP32‑S3 DevKitC‑1 | Los de `upstream/esp-labs/labs.json` marcados `buildable` (Arduino sobre PlatformIO). **Verificado de punta a punta: `02-led`** | pioarduino (Arduino‑ESP32 3.x) | `qemu-esp32s3-edu` | UART0, GPIO, PWM de LEDC (frecuencia y duty), color del WS2812 por RMT y botón BOOT (GPIO0) |
| NUCLEO‑G474RE | **ST‑21** (PWM con TIM3), **ST‑22** (ADC), **ST‑25** (I²C) y **ST‑26** (UART por interrupciones) del handbook de firmware | HAL de ST (`framework = stm32cube`) + arm‑none‑eabi‑gcc | Renode 1.17.1 + `packs/emulators/renode-stm32g474` | USART2 en PA2/PA3 (los pines del VCP del ST‑LINK; UM2505 tabla 11 los nombra LPUART1), LD2 (PA5), PWM de los canales de TIM2/3/4, botón B1 (PC13) por EXTI, ADC1 en A0/A1 desde un deslizador, BME280 virtual en I2C1, y las globales `lab_…` como líneas `[watch]` |
| ESP32‑S3 DevKitC‑1 (drivers de sensores, Etapa 17.5) | **SEN‑01…05**: escaneo I²C, BME688, BMI270, brújula BMM350 y CS por el FXL6408 | wasi‑sdk 34.0 (clang 23.1, `wasm32-wasip1`) con una capa de compatibilidad de ESP‑IDF (`tools/wasm/compat`) | **WebAssembly en el navegador** (Web Worker), contra los modelos de registros de sim-core | El monitor serie (`printf`/`ESP_LOGI`), el bus I²C con sus cuatro sensores y sus deslizadores, o un modelo de sensor (Etapa 17.3) |
| ESP32‑S3 DevKitC‑1 e IM‑V2 (firmware entero con sensores, Etapa 27) | **SEN‑01…05** (eligiendo «QEMU» en el panel) y **ESPA‑04** (BME688 con Wire) | pioarduino 55.03.312‑1 (Arduino‑ESP32 3.3.12 sobre ESP‑IDF 5.5.5); los SEN con un `shim.cpp` que llama a su `app_main` | `qemu-esp32s3-edu` con el controlador I²C del parche `0002` y el **servidor de dispositivos** de sim-core | Lo mismo que en QEMU, más el bus I²C con los sensores de la placa, sus deslizadores, el registro de transacciones y el interruptor de tiempos |
| ESP32‑S3 DevKitC‑1 (piezas SPI, Etapa 27.4) | **03‑display**, **03b‑showcase**, **pin‑check** y el track RFID **R1…R8** (`rfid-lab-r1…r8`) | pioarduino, con las librerías del lab preinstaladas (`make esp-labs-deps`) | `qemu-esp32s3-edu` con GPSPI2/GPSPI3 del parche `0002` y el servidor de dispositivos | La pantalla ST7789 en un lienzo, el lector RC522 con tres tarjetas virtuales, el MCP3008 con ocho deslizadores y el registro SPI |
| Arduino Uno R3 | **UNO‑01…05** y los labs‑proyecto **OBJ‑01…06** y de sistemas **SYS‑01…13** (`packs/firmware/arduino-uno-r3/labs`) | núcleo Arduino AVR sobre PlatformIO (`atmelavr@5.1.0`) → Intel HEX | **avr8js 0.21.1 en el navegador** (Web Worker), no en el servidor | USART0, GPIO, PWM de Timer0/1/2 (frecuencia y duty medidos en los flancos), ADC (control de A0), botón en D2 y TWI (I²C) con el MPU‑6050 de `sim-core` y su deslizador (eje X, Etapa 14.6) |
| Raspberry Pi 5 y Zero 2 W | **RPI‑21, 22, 23, 25 y 28** del handbook de firmware (Python) | ninguno: el Python corre tal cual | **Python en el navegador**: Pyodide 314.0.8 en un Web Worker, con gpiozero 2.0.1.post3 (`MockFactory`) y sustitutos de `smbus2` y `spidev` (Etapa 14.3) | GPIO por gpiozero (LED, relé, servo, botón en GPIO2), PWM (duty y frecuencia, sin forma de onda), I²C bus 1 (TMP102, MPU‑6050 y el ID del BME280), SPI0 con un MCP3008 en CE0 y su deslizador, la consola (`print` y `sys.stdin`) y SQLite en memoria |

Desde la Etapa 22 el runner también compila las variantes por framework (familia `framework-labs`):
ESPA‑0x en Arduino‑ESP32 para la DevKitC y la IM‑V2 (QEMU) y STA‑0x en STM32duino para la NUCLEO
(Renode; ver más abajo).

Las demás labs de esp-labs compilan igual. Al ejecutarse, el panel muestra qué periféricos modela el emulador: Wi‑Fi, BLE e I²S no están modelados en QEMU; I²C sí desde la Etapa 27, y las lecturas sueltas del ADC desde el parche `0003` (abajo).

### El Uno en el navegador (Etapa 11.2)

El runner solo compila: el `.hex` lo descarga un Web Worker de la página
(`apps/web/src/features/emulator/avr.worker.ts`) y lo corre en avr8js
(`packages/sim-core/src/avr`). El worker habla el mismo protocolo JSON que QEMU y Renode por el
WebSocket (`protocol.ts`), así que el panel del emulador no cambia: `workerSocket()` le da a
`createWebSocketAdapter` un "socket" que es el worker. Una vez compilado no gasta CPU del
servidor.

- **Ritmo de tiempo real:** cada 10 ms el worker corre tantos ciclos como tiempo de reloj pasó
  (16 000 por ms), con un tope de 50 ms por tajada: un equipo ocupado se atrasa en vez de
  congelarse. Una vez por segundo informa la razón (`speed`), que el panel muestra como "×1.0".
- **Pines:** se miden como un analizador lógico, en ventanas de 50 ms: un pin que subió dos veces
  o más es PWM (frecuencia por la mediana de los periodos, duty por el tiempo en alto); si no, su
  nivel digital, con la hora de su flanco. Un pulso más corto que la ventana sale como sus dos
  flancos. Los avisos llegan a la página al cerrar la ventana.
- **Periféricos:** `ok` solo lo que probó un firmware real
  (`packages/sim-core/src/avr/machine.test.ts`, con los `.hex` de los cinco labs en
  `packages/sim-core/fixtures/uno`): gpio, usart0, timer‑pwm, adc y, desde la Etapa 13.7, twi
  (con el firmware de prueba `packs/firmware/arduino-uno-r3/fixtures/TWI-MPU6050`, que no es un
  lab). SPI quedó en `partial` desde la línea P: como maestro, con las piezas SPI del catálogo
  (`packages/sim-core/src/parts/catalog-show.test.ts`); no hay modo esclavo. EEPROM queda `missing`. Un test comprueba
  que `board.json` dice exactamente lo mismo.

## Arquitectura

```
web (EmulatorPanel)                    runner (apps/runner, FastAPI)                 contenedores desechables
──────────────────                     ─────────────────────────────                 ────────────────────────
POST /api/build {board,lab,files} ──►  labs.prepare + docker run build-worker  ──►  pio run  (sin red, cuotas)
                                  ◄──  {ok, diagnostics, log, firmware}             └─ firmware.bin / .elf
WS /api/emulate  load{url}        ──►  docker run -i emulator-<motor>          ──►  bridge.py ── QEMU / Renode
  serial / input / reset          ◄─►  JSON por stdin/stdout (+ v, ritmo)      ◄─►  (sin red, raíz de solo lectura)
```

- **Protocolo.** El de `packages/sim-core/src/protocol.ts`, sin cambios de versión. Para el LED WS2812 se agregó el estado de pin `rgb`. Del lado de la web, el panel es un `SimAdapter` más (`createWebSocketAdapter`).
- **Puentes** (`packs/emulators/<motor>/bridge.py`). Corren dentro de la imagen del emulador, solo con la biblioteca estándar, y traducen el emulador a ese protocolo:
  - **QEMU.** UART0 y el chardev `edu` del parche, cada uno por un socket Unix. Los eventos de GPIO, LEDC y RMT, con el tiempo virtual, se convierten en estados de pin según cómo ruteó el firmware cada señal en la matriz GPIO.
  - **Renode.** USART2 por un socket TCP que solo existe dentro del contenedor. LD2 y TIM3 se leen del log de Renode y B1 se maneja por su monitor.
- **Runner** (`apps/runner`). Prepara el trabajo, lanza los contenedores y reenvía los mensajes:
  - Agrega la versión del protocolo y valida lo que entra y sale.
  - Limita los eventos de pin a uno cada 16 ms por pin y retiene siempre el último. Un blinky sin retardo genera miles por segundo.
  - Mata el contenedor al cerrarse el WebSocket o a los 15 minutos.

### Pausa, ritmo y línea de tiempo (Línea T, T1)

Cada motor dice al cargar qué deja hacer con su tiempo (`capabilities`), y solo a la página que
anunció que lo entiende (`features: ["caps"]` en `load`): una web 0.28 no recibe el mensaje. La
página pide un ritmo con `pace`: tiempo simulado por tiempo de reloj, 0 (pausa) o de 0,1 a 4.

| Motor | Pausa | Ritmo | Cómo |
|---|---|---|---|
| avr8js (Uno) | ✅ | ✅ | cada tajada corre `reloj × ritmo`; lo que dura la pausa no se recupera |
| QEMU (ESP32‑S3) | ✅ | ✅ | el servidor de dispositivos retiene sus respuestas, y con ellas a QEMU, que lo consulta al menos cada 10 ms virtuales. Sin ese servidor no hay pausa ni ritmo, y se declara |
| Renode (NUCLEO) | ✅ | ✅ | no tiene un factor de velocidad: en pausa, avanza de a 10 ms con `emulation RunFor`, uno cada `10 / ritmo` |
| Pyodide (Pi) y WebAssembly (sensores) | ✅ en la próxima espera | ✅ en las esperas | el ritmo estira o acorta `time.sleep` y los `delay`; el cálculo entre ellos corre siempre a toda velocidad. Sin JSPI (Safari) no hay ninguno de los dos |

Un ritmo pedido no es un ritmo logrado: 4× depende del equipo, y la página muestra los dos. En la NUCLEO
pedir más de 1× solo acelera los programas que calculan ([medido](fidelidad.md#a-qué-ritmo-corren-qemu-y-renode-c39)).

**La línea de tiempo** (`packages/sim-core/src/timeline.ts`) guarda los cambios de cada pin (4096 por
pin, 60 s) y lo que se dibuja sale de ahí, 80 ms de tiempo simulado detrás del programa, porque avr8js
informa por ventanas de 50 ms. El brillo de un LED es la fracción del cuadro que estuvo encendido:
un pulso de 16 ms se ve. **Retroceder muestra lo registrado; no deshace el programa**, que sigue o
está en pausa, según diga la barra. Lo que no cabe en el búfer se cuenta (`dropped`).

### El puerto serie y los enlaces entre placas (Línea T, T3)

Con `features: ["uart"]`, el motor que lo sabe manda `uart-config` (velocidad real, bits, paridad y
paradas) antes del primer byte a esa velocidad; el que no, lo declara con `uartConfig: false`.

| Motor | `uart-config` | Enlace con otra placa |
|---|---|---|
| avr8js (Uno) | ✅ `usart0`, de UBRR0, UCSR0A y UCSR0C | ✅ D0/D1, el mismo puerto del USB |
| Renode (NUCLEO) | ✅ `usart2`, de su `BaudRate` y de CR1 y CR2 | ✅ D1/D0 (PC4/PC5): `usart1`, aparte de la consola |
| QEMU (ESP32‑S3) | La consola no; `uart1` sí, con el parche `0004` | ✅ GPIO17/18 (`Serial1`): `uart1`, aparte de la consola |
| Pyodide (Pi) | ✅ `serial0`, lo que pide `pyserial` | ✅ GPIO14/15 (`/dev/serial0`) o el USB de la otra placa (`/dev/ttyACM0`) |
| WebAssembly (sensores) | ❌ la consola no es un UART | ❌ |

La página une dos placas en marcha con `uart-open`, `uart-tx` y `uart-rx` (bytes, no texto), después del
`load`. El puente lee la configuración del segundo puerto solo mientras está unido (por el monitor de QEMU o
de Renode) y manda los bytes cuando la página ya la conoce. **Límites:** QEMU y Renode corren tan rápido como
pueda el equipo, así que el desfase con el Uno crece si no llegan a 1× (se vio la ESP32 a 0,37× con el equipo
cargado); se muestra y no pierde bytes. En QEMU, `Serial1` sale por GPIO17/18 aunque el programa pida otros
pines: la matriz de pines no se modela para el UART. La IM‑V2 no se une: sus pines son los de la consola.
Por USB solo se unen la Uno y las Pi. Lo que cruza pasa por `uart-line.ts`
([fidelidad](fidelidad.md#la-línea-uart)). Quién se une con quién sale del netlist del proyecto
(`domain/connections/uart-links.ts`): cada TX en la red del RX del otro, y los GND unidos.

### Los labs del Uno sin servidor de compilación (Línea T, T6)

La guía trae el `.hex` de cada lab del Uno (`packages/sim-core/fixtures/uno`, `make uno-gold`). Sin runner
(perfil Lite), el lab corre ese programa en el navegador y su código queda de solo lectura; con runner,
nada cambia. Los pasos que piden editar el código necesitan el servidor. En ST‑27 la UART de Renode no
sirve para mostrar pérdidas (su cola no tiene límite): el lab reproduce la llegada de bytes con SysTick.

### Aislamiento y cuotas

| | Compilación | Emulación |
|---|---|---|
| Red | `--network none` | `--network none` |
| Privilegios | `--cap-drop ALL`, `no-new-privileges`, UID del usuario | igual, y raíz de solo lectura con `/tmp` en tmpfs (256 MB) |
| Recursos | 3 GB, 2 CPU, 512 procesos, 300 s | 768 MB (QEMU) / 1 GB (Renode), 1 CPU, 128 procesos, 15 min |
| Concurrencia | 2 a la vez | 4 sesiones |
| Lo que manda el alumno | Solo fuentes (`.c .cpp .h .hpp`) con nombres simples: hasta 8 archivos y 256 KB. Nunca `platformio.ini` ni scripts, así que compilar no ejecuta nada suyo | Solo un firmware que compiló este runner (`api/build/<id>/firmware`), de la misma placa |

Las compilaciones comparten `.cache/platformio` (los toolchains) y la caché de objetos de esp-labs, para que una compilación que solo cambia `main.cpp` tarde unos 5 s. Cada firmware se guarda una hora en `.cache/runner/jobs/` y como mucho se guardan 50.

**El runner usa el socket de Docker del host, que equivale a root en el host.** Por eso:

- es un servicio aparte del API (que recibe ZIP), escucha solo en `127.0.0.1` y no acepta nada más que lo descrito arriba;
- en compose el repo se monta en la misma ruta que en el host (`REPO_HOST`, que exporta el Makefile), porque las rutas que pasa a `docker run -v` las resuelve el daemon del host.

Para un despliegue con alumnos reales (Etapa 8) hay que cambiar esto. Las opciones son Docker sin root, un daemon dedicado en otra máquina o una VM, o un runtime como gVisor, además de autenticación.

## `qemu-esp32s3-edu`

El QEMU de Espressif (`esp-develop-9.2.2-20261109`) ejecuta el binario real de los labs, pero el spike de la Etapa 1 mostró tres limitaciones en el ESP32‑S3:

- LEDC y RMT caen dentro de una región que descarta las escrituras;
- el GPIO del S3 solo responde el registro de arranque;
- `rgbLedWrite` (RMT) se queda esperando para siempre.

El parche `packs/emulators/qemu-esp32s3/edu/0001-edu-gpio-ledc-rmt.patch` (GPL‑2.0‑or‑later, como QEMU) agrega tres modelos y un canal de eventos:

| Modelo | Qué hace |
|---|---|
| `esp32s3.edu-gpio` | Los 49 pines: OUT/ENABLE con sus alias W1TS/W1TC, IN con los niveles de afuera, la matriz de salida (FUNC_OUT_SEL) e interrupciones por flanco y por nivel |
| `esp32s3.edu-ledc` | Registros de los 8 canales y 4 timers. Informa duty, resolución, divisor y reloj cuando el firmware los actualiza (PARA_UP / DUTY_START) |
| `esp32s3.edu-rmt` | Transmisión en los canales 0–3: lee la RAM de símbolos (con wrap y umbral), genera TX_END y THR, y decodifica la trama |
| chardev `edu` | Escribe una línea JSON por evento con el tiempo virtual (`{"ns":…,"t":"ledc",…}`). Recibe `gpio <pin> <0|1>` para manejar entradas |

`infra/docker/emulator-qemu-edu/Dockerfile` clona el tag fijado, aplica el parche y compila solo `qemu-system-xtensa`. La fuente modificada es el tag más el parche, los dos públicos. QEMU es un proceso aparte y nunca se enlaza con el código MIT.

Para cambiar el parche:

1. Trabaja en `.cache/qemu-src/qemu`, un clon del tag en la rama `edu`.
2. Regenera el parche con `git add -A && git diff --cached > …/0001-edu-gpio-ledc-rmt.patch`.
3. Reconstruye la imagen.

### El ADC en QEMU

El parche `0003-edu-adc.patch` agrega las lecturas sueltas del ADC1 y el ADC2 (`adc_oneshot`, y con él
`analogRead`): los registros SENS, en `hw/misc/esp32s3_edu_adc.c`. Sin él, un sketch con `analogRead` se
quedaba esperando antes de `setup()`. El voltaje llega por el chardev `edu` como `adc <gpio> <mV>`; el puente
lo manda con cada `input` de GPIO1 a GPIO20. La escala completa es la que publica Arduino‑ESP32 para el S3:
950, 1250, 1750 y 3100 mV según la atenuación. El puente crea además los eFuses de un chip calibrado, para
que `analogReadMilliVolts` funcione. **Límites:** es un conversor ideal, sin ruido ni curvatura, y como
ESP‑IDF corrige la curva del chip real, los milivoltios salen hasta un 6 % bajos cerca de 3 V (3,00 V se lee
2,84 V). No hay lecturas continuas por DMA ni ULP. Una imagen construida antes de este parche se reconoce y
el panel dice que le falta el ADC: se actualiza con `make images`.

### La velocidad del UART en QEMU

El parche `0004-edu-uart-clock.patch` guarda `UART_CLK_CONF`: el reloj del UART y su divisor previo, que
Arduino usa por debajo de 9768 baudios. Sin él, 9600 y 19200 se leían iguales. Con una imagen anterior, el
proyecto dice que ese puerto no está conectado: se actualiza con `make images`.

El parche `0005-edu-parts-edges.patch` informa el PWM del LEDC al servidor y pone los flancos de una pieza
(el encoder de SYS‑02), cada uno a su hora. El parche `0006-edu-spi-dma.patch` hace pasar por los canales
del GDMA la fase de datos de GPSPI2 y GPSPI3, hasta 32 KB por transacción: sin él, `sdspi` no monta la
tarjeta. La tarjeta (`packages/sim-core/src/spi/sd-card.ts`) contesta los comandos del modo SPI, comprueba
los CRC y guarda sus bloques entre un reinicio y otro. **No modela** cuánto tarda una tarjeta real (contesta
al byte siguiente), el desgaste ni sacarla a mitad de una escritura.

### I²C en QEMU y el servidor de dispositivos (Etapa 27)

El parche `0002-edu-i2c-spi-devices.patch` agrega I2C0 e I2C1 en modo maestro (`esp32s3.edu-i2c`, en
`DR_REG_I2C_EXT_BASE`) y el chardev `edudev`. El controlador modela lo que usa el driver
`i2c_master` de ESP‑IDF 5.5 (y la Wire de Arduino‑ESP32 3.x, construida sobre él):

- la lista de comandos COMD0…7 (RSTART, WRITE, READ, STOP, END), cada uno marcado `done` al
  ejecutarse; END pausa la lista hasta el siguiente `trans_start` (así sube el driver los 8 KB del
  BMI270);
- las FIFOs de 32 bytes, sus reinicios y `rxfifo_cnt`/`txfifo_cnt`;
- las interrupciones TRANS_COMPLETE, END_DETECT y NACK. Tras un NACK el controlador manda su
  propio STOP, como el chip: el driver solo espera que baje `bus_busy`;
- el **tiempo de bus**: 10 bits de inicio y dirección, 9 por byte y 1 de parada, a la frecuencia
  que dejan CLK_CONF y SCL_LOW/HIGH (100 o 400 kHz). La interrupción llega cuando ese tiempo pasó
  en el reloj virtual;
- los **pines**: SDA y SCL salen de la matriz GPIO (FUNC_OUT_SEL). Si el firmware rutea el bus a
  otros pines que los de la placa, ningún sensor responde.

Fuente de los registros: ESP32‑S3 Technical Reference Manual, capítulo «I2C Controller (I2C)»
(citado, no copiado), y `i2c_ll.h`/`i2c_reg.h` de ESP‑IDF.

Los sensores **no** están en QEMU. Cada transacción va por `edudev` (un socket Unix) al **servidor
de dispositivos** (`packages/sim-core/src/devices/server.ts`, MIT), un proceso Node aparte que corre
los mismos modelos de sim-core que WebAssembly y el Uno: una sola fuente de verdad. Cada trama lleva
el tiempo virtual del emulador, así los tiempos reales (NACK tras el reinicio, medición en curso)
corren en el reloj del firmware.

- **Protocolo** (`devices/frames.ts`): pedido `u8 op, u8 bus, u16 largo, u64 ns`, y la carga;
  respuesta `u8 estado, u8 n, u16 largo`, la carga y `n` pares `(u8 pin, u8 nivel)`: las entradas
  GPIO que maneja un dispositivo (la IRQ del RC522) y que cambiaron. Operaciones: I²C
  start/write/read/stop, CS y transferencia SPI, `time` y `gpio` (las salidas del GPIO, para los
  CS y el D/C que el firmware maneja con `digitalWrite`).
- **Determinismo.** QEMU corre con `-icount shift=2,sleep=off`: 4 ns por instrucción (cerca de los
  240 MHz del S3) y el reloj virtual avanza solo con las instrucciones. Dos corridas dan el mismo
  registro. Cada 10 ms virtuales QEMU manda `time` y el servidor (`--pace`) retiene la respuesta
  hasta que el reloj de pared lo alcanza: el programa corre a tiempo real y la página recibe `speed`.
- **El puente** (`bridge.py`) arranca el servidor con la placa (`FIRMLAB_BOARD`), le pasa los
  mensajes `timing` e `i2c` de la página y devuelve su `i2c-log`. El runner monta
  `packages/sim-core/src` en `/simcore`, de solo lectura; la imagen trae Node 24. Sin Node o sin
  `/simcore`, QEMU corre como antes, sin sensores (`i2c: "missing"`).
- **Placas.** `devices/boards.ts`: la DevKitC‑1 con el bus en GPIO8/9 y la IM‑V2 en GPIO42/2, las
  dos con el BMM350 (0x14), el BMA530 (0x18, solo su ID), el FXL6408 (0x44), el BMI270 (0x68) y el
  BME688 (0x76).
- **Pruebas sin emulador.** `devices/devices.test.ts`: tramas, el host (ID, NACK, pines
  equivocados, NACK del BMI270 tras el reinicio solo en modo real, registro determinista) y el
  servidor por socket. Con Docker: `test_espa04_reads_the_bme688_inside_qemu` y
  `test_sen03_runs_its_whole_firmware_in_qemu` (`apps/runner/tests/test_api.py`).

### SPI en QEMU (Etapa 27.4)

El mismo parche agrega **GPSPI2 y GPSPI3** como maestros (`esp32s3.edu-spi`, en 0x60024000 y
0x60025000, IRQ `SPI2`/`SPI3`). Modela lo que usan `esp32-hal-spi.c` de Arduino‑ESP32 3.3 (que
escribe los registros directamente) y `spi_master` de ESP‑IDF sin DMA:

- una transacción de usuario con sus fases: comando (USER2), dirección (ADDR), dummy (solo tiempo)
  y datos desde W0…W15 (o W8 con `*_highpart`), hasta 64 bytes; lo que vuelve por MISO se escribe
  en los mismos registros;
- el **tiempo**: los bits a la frecuencia de CLOCK (80 MHz / ((pre+1)(n+1)), o 80 MHz con
  `clk_equ_sysclk`); TRANS_DONE (bit 12 de DMA_INT_RAW) llega cuando ese tiempo pasó;
- **CS por hardware** (CS0…CS5 desde MISC, con `cs_keep_active`) y **CS por GPIO**: QEMU manda al
  servidor cada cambio de las salidas del GPIO, y el servidor sabe qué pieza está seleccionada;
- **escrituras sin espera**: cuando lo elegido en un host es solo de escritura (la ST7789 no tiene
  MISO), el servidor lo dice en su respuesta a `gpio` y `spiCs`, y QEMU manda esas transferencias
  como `spiPost` sin esperar respuesta (MISO lee 0xFF, la línea en reposo). Los CS por hardware
  que no salen a un pin no se informan: Arduino deja los seis habilitados, y eran doce llamadas
  por transacción;
- **velocidad**: con la pantalla refrescando entera, QEMU corre a ~9 % del tiempo real (03‑display
  marca 31 fps en su reloj virtual). El costo es el sondeo de `cmd.usr` mientras dura la
  transferencia: con `-icount` cada lectura de un registro es cara. Decidí conservar el tiempo de
  bus porque el lab mide fps; terminar la transferencia al instante da ×4 pero fps que la placa no
  alcanza. Para cambiarlo: `edu_spi_run` en `esp32s3_edu_spi.c`, el `timer_mod` del final;
- **no modelado:** DMA (GDMA). Una transacción de `spi_master` con DMA (más de 64 bytes) no llega.
  Ningún lab actual la usa: Adafruit_ST7789 y el kit RFID van por la CPU. Tampoco el orden LSB
  primero ni el modo esclavo.

Fuente: ESP32‑S3 Technical Reference Manual, capítulo «SPI Controller (SPI)» (citado, no copiado),
y `spi_ll.h`/`spi_reg.h` de ESP‑IDF.

Las piezas están en `packages/sim-core/src/spi` y la DevKitC‑1 las pone en `devices/boards.ts`:

| Pieza | Bus | CS | Otras líneas | Qué modela |
|---|---|---|---|---|
| ST7789 170×320 (`st7789.ts`) | SPI2 (SCLK 12, MOSI 11) | GPIO10 | D/C GPIO9 | SWRESET, SLPIN/SLPOUT, INVOFF/INVON, DISPOFF/DISPON, CASET, RASET, RAMWR, MADCTL (MV/MX/MY y el orden BGR, contra la figura 33 y la sección 9.1.28 de la hoja de datos del ST7789V, v1.3); la vista es la del módulo del curso, apaisada, con el desplazamiento de 35 columnas: el panel no gira, así que `setRotation(1)` se ve derecho y las otras tres giradas, como en la mesa |
| MCP3008 (`sensors/spi.ts`) | SPI2 | GPIO21 | — | conversión de un canal simple, 10 bits, VREF 3,3 V, byte a byte; los canales diferenciales no |
| RC522 (`rc522.ts`) | SPI3 (SCK 16, MOSI 17, MISO 18) | GPIO15 | IRQ a GPIO13 | registros con sus valores de reinicio, FIFO, Transceive, CalcCRC, MFAuthent, SoftReset, el temporizador y la línea IRQ (IRqInv); tarjetas MIFARE Classic 1K con estados ISO/IEC 14443‑3 (IDLE, READY, ACTIVE, HALT), REQA/WUPA, anticolisión, SELECT, HLTA, READ, WRITE y las operaciones de valor |

- **Tarjetas virtuales.** «Tarjeta A» (UID F0 1A 27 01, «FirmLab» en el bloque 4), «Tarjeta B»
  (F0 2B 38 02) y «Llavero» (F0 3C 49 03), con la clave de fábrica. Los UID son inventados. No hay
  señal de radio ni Crypto1: la respuesta llega en el tiempo del emulador (86 µs más 9 bits por
  byte a 106 kbit/s) y el estado de cifrado es una bandera.
- **En la lección.** Las vistas previas de 03, 03b y R1…R8 tienen el selector «Simulado /
  Emulado»: emulado compila el lab de esp‑labs y lo corre en QEMU. La página manda lo que guarda
  (los tiempos, la tarjeta en el lector) antes de `load`, y el runner lo pasa al puente apenas
  arranca.
- **La página.** El servidor manda `display` (el rectángulo que cambió, RGB565 en base64, cada
  50 ms como mucho), `spi-log` (cada trama de CS: sus primeros 16 bytes y cuántos fueron) y
  `device` (pantalla encendida o dormida). La página manda `device-input` (la tarjeta en el
  lector, los voltios de cada canal). El panel muestra el lienzo, la bandeja de tarjetas en los
  labs RFID, los deslizadores del MCP3008 cuando el firmware le habla y el registro SPI.
- **Librerías.** Los labs de esp‑labs con `lib_deps` (03‑display, el RFID) necesitan sus
  librerías en `upstream/esp-labs/.pio/libdeps`: `make esp-labs-deps` las baja una vez, con red.
  El runner copia las del lab al trabajo, porque PlatformIO escribe un `.lock` en esa carpeta
  aunque no instale nada.
- **Verificado** con el firmware entero en QEMU: 03‑display dibuja «hello, bench», la onda y el
  reloj a 12 fps; R3 lee la Tarjeta A (ATQA 0004, SAK 08) y la muestra; R4 autentica y lee el
  bloque 4 («FirmLab»); R5 escribe un bloque y usa el bloque de valor (`credits`).
- **Hallazgo para el lab R5.** `credits` no manda HLTA al terminar. Con dos órdenes seguidas y sin
  sondeo entre ellas, la segunda no encuentra la tarjeta: sigue seleccionada y toma el WUPA como
  error, como una tarjeta real (ISO/IEC 14443‑3, diagrama de estados). El modelo hace lo mismo.

## Renode y la HAL de ST (`packs/emulators/renode-stm32g474/stm32g474.repl`)

Renode no trae el G474, así que la plataforma se compone con modelos de familias que tienen el mismo IP. Para que la HAL generada por CubeMX arranque hicieron falta tres cosas:

- **RCC** como periférico Python que guarda lo que se escribe y responde las banderas de «listo» que espera la HAL: HSIRDY, HSERDY y PLLRDY siguen a su ON, y SWS sigue a SW.
- **PWR y la interfaz de la flash** como memoria.
- **SysTick** a 170 MHz, para que `HAL_Delay` dure lo que dice.

**TIM2/TIM3/TIM4** son un periférico Python (`pwm_timer.py`) que guarda los registros y escribe en el log la configuración de cada canal. El puente la convierte en PWM sobre el pin del canal (`TIMER_PINS`). No cuenta ni interrumpe. Renode busca el archivo de un periférico Python **solo por ruta absoluta** (no usa `path add`), así que estos tres no están en el `.repl`: el puente los agrega con `LoadPlatformDescriptionFromString` y la ruta de su directorio. El archivo debe ser ASCII (IronPython 2).

Etapa 11.3, con modelos de otras familias del mismo IP:

- **EXTI** del F4 (`STM32F4_EXTI`), con las IRQ agrupadas (EXTI9_5, EXTI15_10) por `CombinedInput`. El SYSCFG no elige puerto: cada puerto va directo a sus líneas. B1 entra a `HAL_GPIO_EXTI_Callback`.
- **ADC1/2** del L5 (`STM32L5_ADC`, el mismo IP del G4). El voltaje de un canal se fija por el monitor con `sysbus.adc12 SetVoltage <µV> <canal>`, en **microvoltios** (1 650 000 → 0x800 con referencia de 3,3 V: medido con ST‑22). La UI lo maneja con el deslizador de A0 (PA0 = IN1) y A1 (IN2).
- **I2C1** es el controlador de FirmLab (`FirmLabI2C.cs`, Etapa 27B), con el **BME688** de sim-core
  en 0x76 detrás, en el servidor de dispositivos: ST‑25 lee el ID **0x61**, el del README. Sin el
  servidor (una imagen sin Node), el puente vuelve al I²C del F7 con el BME280 de Renode (0x60).
- **DWT** (Etapa 27B): `CYCCNT` a 170 MHz, el modelo `Miscellaneous.DWT` de Renode.
- **DMA1/2 y DMAMUX** del L5 están en la plataforma, pero el ADC por DMA (ST‑23) no se verificó.
- Las globales `lab_…` que el lab deja como resultado (`WATCH` en el puente) se leen por el monitor cada 200 ms con su tamaño del ELF (`ReadByte`/`ReadWord`/`ReadDoubleWord`) y se informan como líneas `[watch] nombre = v (0xV)` al cambiar.

El proyecto «tipo CubeMX» (`packs/firmware/nucleo-g474re`) hace lo que generaría CubeMX: PLL a 170 MHz, GPIO, USART2 a 115200 8N1 con su IRQ y TIM3 en PWM a 1 kHz. Después llama a la función del lab, por ejemplo `uart_demo()`. El lab es el `main.c` del handbook sin cambios.

**FDCAN (C3.11).** Renode 1.17.1 sí trae el FDCAN del STM32L5, el mismo periférico del G4: antes aquí decía que
no. FDCAN1 y FDCAN2 están unidos en un bus y corren con la HAL de ST sin cambios: inicio, filtros, cola de
envío e interrupción de recepción (STA‑07). El modelo entrega tramas enteras y al instante. No hay arbitraje, tiempos
de bit, contadores de errores ni falta de ACK: un nodo solo cree que envió bien, y dos tramas seguidas dan una sola
interrupción. Para eso está el simulador de BUS‑02. El `app_can.c` del handbook (ST‑20) no se compiló.

**DAC: analizado y no hecho (C3.11).** ST‑24 pide tres piezas: un modelo del DAC1, TIM6 como disparo y el DMA
circular que los une. Los timers de aquí no cuentan ni interrumpen, y la página necesitaría un osciloscopio
para ver la onda. No cabe en tres vueltas con pruebas, y solo sirve a un lab.

Pendiente: el ADC por DMA (ST‑23), el **DAC** (ST‑24: Renode no tiene un modelo del DAC del G4) y LPUART1 (USART1 sí, C3.2). Los timers no cuentan ni interrumpen.

### STM32duino en el mismo Renode (Etapa 22)

Las variantes STA‑0x (`packs/firmware/nucleo-g474re-arduino`) corren en la plataforma de la HAL sin
otro modelo, con dos ajustes:

- **Consola en USART2.** El variant de STM32duino pone `Serial` en LPUART1 (PA2/PA3, AF12), que
  Renode no modela. El `platformio.ini` lo pasa a USART2 en los mismos pines
  (`-DSERIAL_UART_INSTANCE=2 -DPIN_SERIAL_TX=PA_2_ALT1 -DPIN_SERIAL_RX=PA_3_ALT1`), el puerto del
  ST‑LINK, igual que la HAL. En la placa real funciona igual.
- **HSI48RDY.** El `SystemClock_Config` del variant enciende el HSI48 (el reloj del USB) y espera
  su bandera. El RCC de Python ahora responde CRRCR (0x98): HSI48RDY sigue a HSI48ON. Sin eso, el
  firmware se quedaba antes del `setup()`, sin escribir nada.

| Lab | En Renode |
|---|---|
| STA‑01 | LD2 (PA5) parpadea y el monitor serie lo dice |
| STA‑02 | 1,65 V en A0 → `adc=2048`, 1650 mV; PWM de TIM3 en PA6 a 1 kHz con el duty del potenciómetro |
| STA‑03 | Eco y órdenes `on`/`off`/`status` sobre LD2 |
| STA‑04 | El BME688 del curso por la Wire de STM32duino, con el driver del bloque: `T=22.00 C …` cada segundo, y el deslizador lo cambia (Etapa 27B) |
| STA‑05 | El MCP3008 por SPI1 con SPI.h: los ocho canales cada medio segundo; los deslizadores de la página fijan sus voltios (Etapa 27B) |

### SPI en la NUCLEO (Etapa 27B.3)

SPI1 es `FirmLabSPI.cs` (MIT), el SPI del G474 como maestro. Las referencias son del RM0440,
capítulo 42:
- **42.5.9.** Las FIFO de 32 bits y FRXTH. Un acceso de 16 bits a DR mueve dos tramas de 8.
- **42.5.10.** Las banderas TXE, RXNE, BSY, FTLVL, FRLVL y OVR.
- **42.9.** El reloj, PCLK/2^(BR+1).

Cada trama va al mismo servidor de dispositivos que el GPSPI de QEMU, con las mismas piezas y en
el bus 1. En el conector Arduino:

| Pieza | Chip‑select | Otros pines |
|---|---|---|
| Pantalla ST7789 | D10 (PB6) | D/C en D9 (PC7) |
| RC522 | D8 (PA9) | — |
| MCP3008 | D7 (PA8) | — |

Los CS y el D/C son GPIO, como los manejan STM32duino y las bibliotecas. El controlador pone
ganchos del bus en las escrituras a MODER, ODR, BSRR y BRR de GPIOA…D (RM0440 9.4). Cada cambio
llega al servidor en el momento, con el pin numerado como puerto·16 + n.

Una primera versión leía ODR antes de cada trama y perdía el pulso de CS entre dos lecturas: el
MCP3008 veía 27 bytes seguidos y respondía 0 en los canales 1…7. Las escrituras a la pantalla, que
es solo de escritura, salen sin esperar respuesta (`spiPost`), igual que en QEMU.

Queda sin modelar:
- el NSS por hardware, CRC, el modo TI, I²S y las peticiones de DMA;
- cuándo cae exactamente la línea IRQ del RC522 (C3.6): el servidor informa la hora cada 1 ms desde que el
  sketch selecciona el lector, así que la interrupción llega hasta 1 ms tarde. Antes de eso, D2 es del sketch.

Verificado:
- STA‑05: 1,65 V en CH0 → 512 y 3,3 V en CH3 → 1023, una trama de 3 bytes por lectura;
- con SPI.h a secas: VersionReg del RC522 = 0x92, y un cuadrado de 10×10 rojo en la ST7789
  (`apps/runner/tests/fixtures/nucleo_spi_parts.cpp`).

### Por qué STA‑04 se quedaba sin salida (Etapa 27B.1)

El firmware no llegaba al I²C. `Wire.begin()` llama a `TwoWire::recoverBus()`, que mide sus pausas
con `delayMicroseconds()` de STM32duino, y esta cuenta con el `CYCCNT` del DWT. La plataforma no
tenía DWT: Renode avisaba «ReadDoubleWord from non existing peripheral at 0xE0001004» (el
`DWT_CYCCNT`), la lectura daba siempre 0 y la pausa no terminaba nunca. Se agregó el DWT de Renode a
la frecuencia del núcleo. La unidad está descrita en el Arm v7‑M Architecture Reference Manual,
C1.8.

Con el DWT, el `STM32F7_I2C` sí sigue a la Wire registro por registro. Las referencias son RM0440
39.4.9, «I2C controller mode», y 39.9, «I2C registers»:
- **ISR.** TXIS antes de cada byte; TC cuando terminan NBYTES sin AUTOEND (el reSTART del driver);
  RXNE por cada byte leído; STOPF tras el STOP.
- **NACKF.** Nunca hizo falta: el sensor responde.
- **TIMINGR.** El modelo lo guarda sin usarlo («Unhandled bits … SCLL, SCLH, SCLDEL, PRESC»): cada
  transacción toma tiempo cero.
- **CR2.** El bit NACK de CR2 no está modelado.

El lab decía «no responde» por otra razón: el BME280 de Renode contesta 0x60 y el driver del BME688
espera 0x61.

Por eso no se parcheó el modelo de Renode. I2C1 pasó a un controlador propio, `FirmLabI2C.cs` (MIT),
que hace dos cosas:
- **El bus.** Hace la máquina del controlador de 39.4.9: START, NBYTES, RELOAD, AUTOEND, TXIS, RXNE, TC,
  TCR, STOPF, y NACKF con su STOP automático. Toma el tiempo de cada byte de TIMINGR (39.4.10:
  (SCLL+1 + SCLH+1)·(PRESC+1) ciclos de I2CCLK por bit).
- **Las transacciones.** Las manda al servidor de dispositivos con las tramas de la Etapa 27 y el
  tiempo virtual de Renode. Así la NUCLEO usa los modelos y los tiempos de la ESP32 y del navegador.

Queda sin modelar: el modo esclavo, las direcciones de 10 bits, SMBus/PEC, las peticiones de DMA,
los filtros y el estiramiento del reloj. El puente arranca el servidor como el de QEMU
(`FIRMLAB_BOARD=nucleo-g474re`: I2C1, el BME688 en 0x76) y devuelve su `i2c-log` a la página.

Las variantes Arduino‑ESP32 ESPA‑0x (`packs/firmware/esp32-arduino`) corren en `qemu-esp32s3-edu`
como los labs de esp-labs: ESPA‑01 (el WS2812 de GPIO48 cambia de color) y ESPA‑03 (eco) se
verificaron. ESPA‑04 (BME688) corre desde la Etapa 27, con el I²C del parche `0002` y el BME688 de
sim-core, en la DevKitC (GPIO8/9) y en la IM‑V2 (GPIO42/2). ESPA‑05 (Wi‑Fi y MQTT) compila, pero QEMU
no modela la radio. La matriz completa está en [`paridad-frameworks.md`](paridad-frameworks.md).

Verificado en Renode 1.17.1 con el firmware real (2026-12-06): ST‑21 escribe `pwm ch1 psc=169 arr=999 ccr=250` en TIM3 y dos pulsaciones de B1 dejan `lab_b1_presses = 2`; ST‑22 lee 2048 con 1,65 V en A0; ST‑25 lee el ID 0x60 del BME280 sin errores (desde la Etapa 27B, el 0x61 del BME688 de sim-core).

### Los drivers de la ESP32 en el navegador (Etapa 17.5)

Hasta la Etapa 27 QEMU no modelaba el I²C del ESP32‑S3. Por eso los labs de sensores de la ESP32
corren por defecto **el driver del bloque y el `main.c` del alumno, compilados a WebAssembly**, contra los mismos modelos de registros de sim-core que la prueba de
oro. Es el mismo C que se grabaría en la placa. Lo que cambia es lo que hay debajo del driver.

- **Capa de compatibilidad** (`tools/wasm/compat`): cabeceras mínimas de ESP‑IDF.
  - `freertos/FreeRTOS.h` y `freertos/task.h`, con tick de 100 Hz y `vTaskDelay`.
  - `esp_err.h`, `esp_log.h` y `esp_timer.h`.
  - `driver/i2c_master.h`.

  `firmlab_wasm.c` implementa `i2c_master_*` con tres importaciones del módulo `firmlab`: `i2c`, `delay` y `now_ms`. `main` llama a `app_main`.
- **Compilación.**
  - Labs sin cambios: `make wasm-drivers` (`tools/wasm/build-drivers.sh`) deja los `.wasm` en `packages/sim-core/fixtures/wasm/`, con un `manifest.json` (SHA‑256 de las fuentes y de cada `.wasm`, versión de wasi‑sdk). Así un lab sin cambios corre sin servidor, también en Lite.
  - Labs que editó el alumno: los compila el runner con el formato `wasm`, en el contenedor `firmlab/wasm-worker` (`--network none`, repo de solo lectura, 1 GB). Los errores llegan con el archivo y la línea del alumno.
- **Ejecución** (`packages/sim-core/src/wasm`): `runWasm` corre el módulo en un Web Worker.
  - WASI mínimo: `fd_write`, `fd_fdstat_get`, `fd_close`, `fd_seek`, `clock_time_get`, `environ`/`args` y `proc_exit`.
  - Con **JSPI** (`WebAssembly.Suspending` para `delay`, `promising` para `_start`), `vTaskDelay` espera de verdad y el bucle del alumno avanza a ritmo real, hasta 15 min.
  - Sin JSPI, el programa corre de un tirón con tiempo simulado, hasta 30 s simulados. El panel lo avisa.
  - En los dos casos, el bus I²C tiene el BMM350 (0x14), el FXL6408 (0x44), el BMI270 (0x68) y el BME688 (0x76).
- **Comprobación.** Cada lab SEN tiene un patrón para su monitor serie (`block-labs.ts`). `drivers.test.ts` corre los cinco `.wasm` contra los modelos. Hay además un driver con un registro equivocado (`bme688-wrong-register.wasm`, `REG_COEFF_1 = 0x8B`), que debe fallar.
- **Qué no cubre.** Solo I²C con los cuatro sensores del bus. No cubre Wi‑Fi, BLE, SPI (la microSD) ni GPIO, y el tiempo del driver de ESP‑IDF es una constante (108 µs por transacción). Para eso está QEMU, o la placa.
- **El mismo lab en QEMU (Etapa 27).** Con el runner y sus imágenes, el panel ofrece «QEMU
  (firmware completo)». El runner compila los mismos archivos del alumno para el chip (familia
  `sensor-labs`, formato `bin`): el ejemplo es el programa, un `shim.cpp` llama a su `app_main`
  desde `setup()` y los bloques de los que depende van a `lib/`, como en `make blocks-build`. Es el
  firmware que se grabaría, con el `i2c_master` de ESP‑IDF sobre el controlador emulado.
- **Licencias.** El `.wasm` incluye partes de wasi‑libc: musl (MIT), cloudlibc (BSD‑2) y dlmalloc (CC0). Están en `fixtures/wasm/NOTICE.md` y en `THIRD_PARTY_NOTICES.md`.

## Matriz de simulación por placa y sensor (Etapa 13.7)

Un esquema único describe cada pieza de proyecto: `packs/components/<id>/module.json`
(`packages/pack-schema/src/module.ts`). Su bloque `simulation` dice qué modelo la representa
(`analog`, `digital-in`, `digital-out`, `pulse`, `i2c-registers` o `none`) y en qué motores
funciona hoy **con el alumno cambiando su valor desde la interfaz**. Un test de
`packages/pack-schema` rechaza una pieza que nombre un motor que ninguna placa corre.

La capa común de modelos está en `packages/sim-core/src/sensors`. Cada modelo se escribe una
vez en las unidades de la pieza (voltios, nivel, g) y cada motor lo recibe por un adaptador
(`applySensor`):

- `RegisterDevice` es un dispositivo I²C de registros con puntero, como la mayoría de los
  sensores.
- `Mpu6050` implementa WHO_AM_I = 0x68, PWR_MGMT_1 = 0x40 al reset (dormido) y la aceleración a
  16384 LSB/g, citando el mapa de registros y la especificación de InvenSense.
- `Bme280Id` implementa solo el ID 0x60. Las medidas compensadas no están modeladas.

| Pieza (modelo) | Uno · avr8js | ESP32‑S3 · qemu‑esp32s3‑edu | ESP32‑S3 · WebAssembly (Etapa 17.5) | NUCLEO‑G474RE · Renode | Pi 5 / Zero 2 W |
|---|---|---|---|---|---|
| Pulsador (`digital-in`) | ✅ en D2 (UNO‑04) | ✅ BOOT (GPIO0) | — | ✅ B1 (PC13, EXTI) | ✅ GPIO2 (`Button(2)` de gpiozero) |
| LED, relé (`digital-out`) | ✅ cualquier pin | ✅ GPIO por el parche `edu` | — | ✅ GPIO | ✅ cualquier GPIO (gpiozero) |
| LED RGB, servo (PWM) | ✅ Timer0/1/2 | ✅ LEDC (parche `edu`) · servo no probado | — | ✅ TIM2/3/4 (registros) · servo no probado | ⚠️ duty y frecuencia que fija gpiozero, sin forma de onda (`PWMLED` probado; servo no probado) |
| Potenciómetro, LDR (`analog`) | ✅ A0 (UNO‑05) | ✅ GPIO1 a GPIO20 (ESPA‑02), conversor ideal | — | ✅ A0/A1 (ST‑22) | ⚠️ solo por el MCP3008 en SPI0 (RPI‑22); la Pi no tiene ADC |
| BME280 (`i2c-registers`) | ⚠️ solo el ID, en sim-core; sin control en la interfaz | ❌ sin control en la interfaz (el bus sí está, Etapa 27) | ❌ sin modelo en el bus de WebAssembly | ⚠️ solo si falta el servidor de dispositivos: el puente vuelve al modelo propio de Renode (ID 0x60) | ⚠️ solo el ID, por smbus2 |
| MPU‑6050 (`i2c-registers`) | ✅ TWI con el deslizador del eje X (Etapa 14.6) | no verificado: el bus está (Etapa 27), pero ningún lab lo usa | ❌ sin modelo en el bus de WebAssembly | no verificado | ✅ smbus2 con el deslizador del eje X |
| TMP102 (sim-core, sin pieza en el catálogo) | — | — | — | — | ✅ RPI‑23 por smbus2, con deslizador |
| BMI270 (`i2c-registers`, Etapa 16.3) | ✅ prueba de oro: el driver del bloque `bmi270` sube el archivo de configuración y lee `init_ok` | ✅ SEN‑03 con el firmware entero (Etapa 27) | ✅ SEN‑03: el driver del bloque sube el archivo de configuración y lee `BMI270 status 1` | ❌ (estimado abajo) | ✅ por smbus2 (el modelo es el mismo; sin lab propio aún) |
| BME688 (`i2c-registers`, Etapa 16.3) | ✅ prueba de oro: °C, hPa, %HR y ohm compensados por el driver del bloque `bme688` | ✅ SEN‑02 y ESPA‑04 con el firmware entero (Etapa 27) | ✅ SEN‑02: °C y Pa compensados por el driver del bloque; deslizadores o un modelo de sensor | ✅ ST‑25 y STA‑04 por `FirmLabI2C.cs` y el servidor de dispositivos (Etapa 27B); STA‑04 con deslizador | ✅ prueba de oro: el bloque Python `bme688-smbus` en Pyodide; lab **RPI‑BME** con deslizador y comprobación automática |
| BMM350 (`i2c-registers`, Etapa 16.3) | ✅ prueba de oro: µT y °C con los 2 bytes de relleno y la OTP | ✅ SEN‑04 con el firmware entero (Etapa 27) | ✅ SEN‑04: µT y rumbo, con la OTP | ❌ | ✅ por smbus2 (sin lab propio aún) |
| FXL6408 (`i2c-registers`, Etapa 16.3) | ✅ prueba de oro: el CS de la SD en IO0, con su historial de cambios | ✅ SEN‑05 con el firmware entero (Etapa 27) | ✅ SEN‑05: el CS en IO0 cambia y el lab lo lee | ❌ | ✅ por smbus2 |
| microSD por SPI (C3.5) | ❌ | ✅ SEN‑06 con el firmware entero: `sdspi` de ESP‑IDF con DMA y FatFs sobre una tarjeta virtual FAT32 de 4 GB. Escribe, relee tras reiniciar y el panel muestra y descarga el archivo | ❌ sin SPI (solo I²C) | ❌ sin probar con una biblioteca de STM32 | ❌ (el bloque se comprueba compilando) |
| ST7789 (`spi-device`, Etapa 27.4) | ❌ | ✅ 03‑display, 03b y R1…R8: el lienzo muestra lo que dibuja Adafruit_ST7789 | ❌ sin SPI | ✅ SPI1, CS D10 (PB6), D/C D9 (PC7), por `FirmLabSPI.cs` (Etapa 27B.3); probado con SPI.h a secas | ❌ |
| RC522 (`spi-device`, Etapa 27.4) | ❌ | ✅ R1…R8 con tres tarjetas virtuales: leer, autenticar, escribir, valor | ❌ | ✅ SPI1, SS D8 (PA9), con la IRQ en D2 (PA10) por EXTI desde que el sketch selecciona el lector (C3.6; hasta 1 ms tarde); VersionReg 0x92 con SPI.h | ❌ |
| MCP3008 (`spi-device`, Etapa 27.4) | ❌ | ✅ en SPI2 con CS GPIO21 y ocho deslizadores (sin lab propio en QEMU: ESP‑23 es de ESP‑IDF) | ❌ | ✅ SPI1, CS D7 (PA8): STA‑05 con los deslizadores (Etapa 27B.3) | ✅ RPI‑22 por `spidev` |
| SSD1306 (`i2c-registers`) | ❌ sin modelo | ❌ | ❌ sin modelo en el bus de WebAssembly | ❌ | ❌ sin modelo |
| DHT22 (protocolo propio) | ❌ sin modelo | ❌ | — | ❌ | ❌ |
| Servo SG90 (`servo`, Etapa 23) | ✅ Timer1 a 50 Hz: el ejemplo pide 60° y el modelo lee 60° (`parts/firmware.test.ts`) | ⚠️ LEDC llega con frecuencia y duty (como el LED RGB); el ejemplo con `ledcAttach` solo se compiló | — | ⚠️ PC7 es TIM3_CH2, que Renode informa; el ejemplo de STM32duino solo se compiló | ✅ `AngularServo(18)` en Pyodide: el brazo sigue los ángulos del programa |
| Motor DC + TB6612FNG (`dc-motor`) | ✅ sentido y velocidad con AIN1/AIN2/PWMA/STBY | ⚠️ GPIO y LEDC informados; ejemplo solo compilado | — | ⚠️ PWMA en PB4 (TIM3_CH1); ejemplo solo compilado | ✅ `PWMOutputDevice` y `DigitalOutputDevice` |
| Relé (`relay`) | ✅ | ⚠️ GPIO como el LED; ejemplo solo compilado | — | ⚠️ GPIO; ejemplo solo compilado | ✅ `OutputDevice(27)` |
| Zumbador activo (`buzzer-active`) | ✅ | ⚠️ GPIO; ejemplo solo compilado | — | ⚠️ GPIO; ejemplo solo compilado | ✅ `Buzzer(17)` |
| Zumbador pasivo (`buzzer-passive`) | ✅ `tone()` en Timer2: frecuencia medida | ⚠️ `tone()` usa LEDC; ejemplo solo compilado | — | ❌ `tone()` de STM32duino conmuta el pin desde la interrupción de un timer que Renode no modela | ✅ `TonalBuzzer(17)`: la nota que fija gpiozero |
| Tira WS2812B (`ws2812`) | ✅ dispositivo junto a la CPU: decodifica los flancos ciclo a ciclo y avisa si un tiempo sale de la hoja | ❌ el RMT del parche `edu` decodifica una trama de un solo LED (el LED de la placa); la tira de N LEDs no está | — | ❌ el bit‑bang con DWT necesita flancos con tiempo de ciclo; Renode informa niveles sin ese tiempo | ❌ la Pi 5 no maneja WS2812 desde Python sin un driver del kernel |
| HC‑SR04 (`hc-sr04`) | ✅ dispositivo junto a la CPU: mide el TRIG y responde el ECHO con el ancho de la distancia (37 cm exactos) | ❌ el eco necesita responder en microsegundos dentro del tiempo virtual; el canal `edu` lleva eventos, no respuestas a tiempo | — | ❌ igual: sin un periférico de Renode que responda | ❌ `DistanceSensor` de gpiozero espera un ECHO que nadie produce en `MockFactory` |
| Paso a paso 28BYJ‑48 (`stepper`) | ✅ dispositivo junto a la CPU: sigue cada cambio de las cuatro entradas del ULN2003 y cuenta medios pasos, pasos perdidos y secuencias no válidas | ❌ los pines llegan a la página cada 50 ms: a esa cadencia se pierden pasos, así que no se dibuja el giro | — | ❌ igual | ❌ igual |
| Servo de rotación continua (`servo-continuous`), LED RGB (`led-rgb`) | ✅ desde el pulso y los tres PWM del Uno | ⚠️ como el servo y el motor: LEDC informado; ejemplo solo compilado | — | ⚠️ igual que el servo y el motor; ejemplo solo compilado | ⚠️ PWM de gpiozero; ejemplo no corrido en el navegador |
| LDR GL5528 (`ldr`) | ✅ A0 con el deslizador de luz (curva del modelo) | ✅ como el potenciómetro | — | ✅ A0/A1 como el potenciómetro | ✅ por el MCP3008 en SPI0 (`spidev`), con el deslizador |
| Teclado 4×4 (`keypad`) | ✅ dispositivo junto a la CPU: la columna sigue a la fila barrida en el mismo ciclo | ❌ el barrido necesita que la columna responda al instante | — | ❌ igual | ❌ las columnas de `MockFactory` no siguen a las filas |

**Sistemas (línea T, T2c y T2d).** Los labs SYS‑01…13 corren en el Uno: su planta
(`packages/sim-core/src/systems`) es un dispositivo junto a la CPU, sigue cada flanco con su ciclo y
responde en los pines y en el ADC. Cuatro corren además en otras placas (C3.3), con el mismo programa y los
mismos criterios que en el Uno, y la planta en otro lugar:

- **En el servidor de dispositivos** (`devices/host.ts`, `addPart`), con el tiempo del emulador: SYS‑08 en la
  ESP32‑S3 y la NUCLEO, y SYS‑02 y SYS‑03 en la ESP32‑S3. QEMU le informa cada flanco de un GPIO y el PWM del
  LEDC con su instante; Renode no, y por eso la NUCLEO solo tiene ahí piezas del bus I²C. I2C1 le dice la hora cada 10 ms para que
  el brazo siga moviéndose entre dos transacciones.
- **En la página** (`parts/page-plant.ts`): SYS‑07 en la ESP32‑S3 y la NUCLEO. La planta recibe el ancho de
  pulso ya medido, no cada flanco.
- **Junto a Python**, en la Pi 5: SYS‑08.

El encoder de SYS‑02 le responde al programa por dos pines. Un viaje por flanco costaría 1 ms real, así que
el servidor entrega juntos los de los últimos 5 ms y QEMU pone cada uno con su propio temporizador
(parche `0005`): el eje llega al programa 5 ms tarde, siempre los mismos. En la NUCLEO no hay encoder. Es un
modelo con cifras ilustrativas, no una emulación.

| Sistema | Uno (avr8js) | ESP32‑S3 (QEMU) | NUCLEO (Renode) |
|---|---|---|---|
| Motor con encoder en cuadratura | ✅ A y B a 90°. El programa de SYS‑02 cuenta **80 000 flancos por segundo sin perder ninguno**; a 100 000 pierde 58 de 50 000 (medido, `labs.test.ts`) | ✅ por interrupción de GPIO: SYS‑02 cuenta **120 000 flancos por segundo sin perder ninguno**; a 140 000 ya no alcanza, y ahí también topa el simulador, que entrega unos 136 000 (medido, `test_api.py`). Sin modelo de PCNT | ❌ los TIM son un registro sin contador (`pwm_timer.py`) y Renode no recibe flancos con su instante: falta un modelo de timer con modo encoder |
| NEMA 17 con STEP/DIR (A4988, DRV8825) | ✅ pulso mínimo, ENABLE, micropasos, pasos perdidos | ✅ cada flanco llega al servidor de dispositivos: 3200 pulsos y 0 perdidos con rampa; sin ella, 3184 (`test_api.py`). Una vuelta de 0,585 s simulados tarda unos 6 s reales: QEMU gasta cerca de 1 ms por flanco, con la pieza o sin ella | ❌ los flancos de TIM y GPIO no salen de Renode |
| Bobina con MOSFET y diodo | ✅ | ❌ | ❌ |
| Actuador lineal con finales de carrera | ✅ | ❌ | ❌ |
| Placa térmica con retardo | ✅ | ❌ | ❌ |
| Batería LiPo y su divisor | ✅ (se descarga 60 veces más rápido) | ❌ | ❌ |
| Brushless con ESC (SYS‑07) | ✅ armado, rampa, pérdida de señal y hélice | ✅ por LEDC a 50 Hz, con la planta en la página; el pulso llega con la resolución del ciclo que informa QEMU | ✅ por TIM3 (PA6), con la planta en la página |
| PCA9685 con un brazo de 4 ejes (SYS‑08) | ✅ registros por I²C; 50,03 Hz con preescalador 121. También en la **Pi 5** (Pyodide, `smbus2`) | ✅ por `Wire` en GPIO8 y GPIO9 | ✅ por `Wire` en I2C1 (PB9, PB8) |
| Robot de dos ruedas (SYS‑09) | ✅ ideal o real, con semilla | ❌ | ❌ |
| Eje CNC con final de carrera (SYS‑10) | ✅ 400 pulsos por mm | ❌ | ❌ |
| AS5600 en un eje (SYS‑11) | ✅ RAW ANGLE, ANGLE y STATUS | ❌ | ❌ |
| Dos servos DYNAMIXEL 1.0 semidúplex (SYS‑12) | ✅ a 57 600 baudios por `SoftwareSerial` | ❌ | ❌ |
| Robot equilibrista (SYS‑13) | ✅ MPU‑6050 con giróscopo, encoder y TB6612; lazo a 200 Hz. De pie 62 s con un empuje de 0,4 N: 5,7° en el peor momento (medido, `balancer.test.ts`) | ❌ | ❌ |

**FOC‑01** no corre en ninguna placa emulada: su C (`packs/wasm-labs/foc`) se compila a WebAssembly con el
runner y gobierna un motor modelado a 10 kHz (`packages/sim-core/src/systems/foc-motor.ts`). La página lo
rotula «tu algoritmo, hardware modelado».

**Las líneas de RS‑485 y CAN no se emulan.** BUS‑01 y BUS‑02 son simuladores didácticos, y la página lo rotula:
ningún motor de aquí trae un transceptor RS‑485 ni el TWAI de la ESP32‑S3. En la NUCLEO, STA‑07 sí corre
en dos FDCAN de Renode, pero sin arbitraje ni errores: eso lo muestra el simulador. Sus modelos son `packages/sim-core/src/serial/rs485.ts` y `can.ts`; qué tratan y qué no está en
[fidelidad.md](fidelidad.md#rs485-y-can).

La red de un proyecto IoT no corre en ningún emulador de placa: es una **simulación propia en la página** (`domain/iot-sim.ts`) con broker MQTT (`+`, `#`, QoS 0/1, retenidos), UDP, TCP y BLE, pérdida, latencia y caída por enlace, y nodos ESP32 que son modelos de comportamiento, no firmware. En la Pi del navegador, un `paho.mqtt.client` falso con el broker dentro del proceso de Python deja correr los bloques suscriptores tal cual. Detalle en [iot.md](iot.md).

✅ verificado con el programa real · ⚠️ parcial · ❌ no se puede hoy · — no aplica.

Las piezas de la Etapa 23 tienen un **modelo de comportamiento** en `packages/sim-core/src/parts` (ángulo del servo, giro y corriente del motor, clic del relé, tono del zumbador, curva de la LDR) que lee el estado de pin que cada motor ya informa, así que sirve en todos. Tres piezas necesitan responderle a la CPU dentro del mismo ciclo (el eco del HC‑SR04, la columna del teclado, la decodificación de la tira): son **dispositivos** (`parts/devices.ts`) que solo corren junto a avr8js, donde la página y la CPU comparten el reloj. En «Pruébalo» (#/parts/:id) corre el `.hex` precompilado del ejemplo del Uno (`make parts-fixtures`) sin el runner, o el Python de la Pi.

Pruebas por motor:

- **avr8js:** `packages/sim-core/src/avr/machine.test.ts`. Los labs UNO‑01…05 y
  `TWI-MPU6050`: lee WHO_AM_I, lo despierta y lee la aceleración que fija la prueba. Sin
  dispositivo, el mismo sketch recibe NACK.
- **Modelos:** `packages/sim-core/src/sensors/sensors.test.ts` y, desde la Etapa 16.3,
  `blocks.test.ts` (BME688, BMI270, BMM350, FXL6408).
- **Prueba de oro (Etapa 16.3):** `packages/sim-core/src/avr/gold.test.ts`. Los drivers C de
  `packs/blocks` (bme688, bmi270, bmm350, fxl6408) **sin modificar** se compilan para el
  ATmega328P con `make uno-gold` (sketch `packs/firmware/arduino-uno-r3/fixtures/GOLD-BLOCKS`,
  que solo les da un `sensor_bus_t` hecho con Wire) y corren en avr8js contra los modelos. Son
  dos lecturas independientes de las mismas hojas de datos: si el driver o el modelo se aparta,
  falla. En la Pi, `apps/web/src/features/emulator/pi/pi-engine.test.ts` corre el bloque
  `bme688-smbus` en Pyodide contra el mismo modelo.
- **Renode y QEMU:** `make runner-test RUNNER_DOCKER_TESTS=1` (ST‑21/22/25/26, `02-led`).
- **WebAssembly (Etapa 17.5):** `packages/sim-core/src/wasm/drivers.test.ts` (los cinco drivers y el
  equivocado), `apps/web/src/content/guided/sensor-checks.test.ts` (los patrones de SEN‑01…05) y,
  con Docker, `test_sen02_compiles_to_webassembly_and_reports_the_students_errors` del runner.
- **Proyectos:** `apps/web/src/domain/project-wiring.test.ts` (qué pieza se simula en qué placa).
- **Labs‑proyecto (Etapa 23.6):** `packages/sim-core/src/parts/object-labs.test.ts` corre los seis
  `.hex` OBJ‑01…06 (`make uno-fixtures`) contra los modelos y dispositivos de sus piezas: la barrera
  abre y cierra con su histéresis, el radar entrega 19 puntos y encuentra la caja, la lámpara se
  enciende de a poco en la oscuridad, la cerradura abre con la clave y se bloquea tras tres malas, el
  seguidor se centra en la lámpara y la alarma suena, cierra el relé y avisa.

### Un PWM lento se informa por su pulso (Etapa 23.6)

`AvrMachine` informaba un cambio de PWM solo si el ciclo útil cambiaba más de 0,004. A 50 Hz eso son
80 µs de pulso, unos 14° de un servo: el radar, que avanza de a 10°, no movía el brazo en la vista.
Ahora también cuenta un cambio de pulso mayor que 20 µs (≈ 3,6° de servo). Para un LED a 490 Hz el
criterio de ciclo útil sigue siendo el que manda.

### Lo que el emulador no muestra de las piezas

- La caída de tensión de un servo o un motor al arrancar, el ruido que meten en la línea de 5 V y
  el reinicio de una placa por eso: el modelo da la corriente, no la fuente.
- El rebote de un contacto (teclado, puerta): el modelo cambia limpio; el antirrebote de los labs se
  explica, pero en el emulador no se ve.
- El ancho del haz del HC‑SR04 (≈ 15°) y los ecos en ángulo: el radar ve la caja exactamente entre
  40° y 60°.
- Que la tira WS2812 de 5 V acepte o no 3,3 V en DIN: en el emulador siempre decodifica.

### Tiempos reales por motor y sensor (Etapa 18)

Desde la Etapa 18 los modelos I²C tienen **tiempos reales**, medidos en una IM-V2 de
InertialMetrics: reinicio con NACK, duración de la medición, dato listo que se borra al leer y costo de
cada transacción en el bus. El interruptor **Tiempos: reales / ideales** de los labs elige el modo. El
modo «real» es el predeterminado en los labs guiados y en Proyectos (decisión D6). Detalle, tabla de
fidelidad y límites en [fidelidad.md](fidelidad.md).

| Sensor | Uno · avr8js | ESP32‑S3 · WebAssembly | ESP32‑S3 · QEMU | NUCLEO · Renode | Pi · Pyodide |
|---|---|---|---|---|---|
| BME688 | ✅ reloj de los ciclos de la CPU; el bus no cobra ciclos | ✅ el reloj del bus en µs (`vTaskDelay`, `esp_rom_delay_us`, `esp_timer_get_time`); prueba dorada con y sin espera | ✅ el reloj virtual de QEMU (`-icount`); sin esperas, la primera lectura sale de registros vacíos (Etapa 27) | ✅ el reloj virtual de Renode y el tiempo de bus de TIMINGR; sin esperas, la misma primera lectura vacía (Etapa 27B) | ✅ `time.monotonic()` simulado; prueba dorada |
| BMI270 | ✅ igual que el BME688 | ✅ prueba dorada: sin esperas da NACK y el arranque falla | ✅ sin esperas: 2 NACK tras el reinicio y `BMI270: error -1`, como en la placa | ❌ | ✅ NACK durante el reinicio = `OSError 121` |
| BMM350 | ✅ | ✅ con esperas (sin copia sin espera) | ✅ con esperas | ❌ | ✅ |
| FXL6408 | ⚠️ solo el bus (no tiene esperas propias) | ⚠️ solo el bus | ⚠️ solo el bus | ❌ | ⚠️ solo el bus |
| MPU‑6050, TMP102, MCP3008, BME280 (ID) | — sin medir: al instante | — | — | — | — |

Mensajes nuevos del protocolo: `timing` (página → motor, `real` o `ideal`; se manda antes de
`load` y cada vez que se cambia) e `i2c-log` (motor → página: lotes de hasta 200 transacciones con
los ms simulados, la dirección, L/E, el registro, ACK o NACK y los bytes). Un emulador del servidor
ignora `timing` y no manda `i2c-log`.

**Medidor de consumo (Etapa 18.9).** Los motores del navegador mandan `power` cerca de una vez
por segundo (y wasm también al terminar): cuánto tiempo simulado pasó cada parte en cada estado
(`packages/sim-core/src/power.ts`). El CPU de avr8js está `active` o en el modo de sueño que
eligió SMCR. `SLEEP` ahora duerme: en idle los timers siguen; en power-down, power-save y standby
se detienen y solo despiertan el watchdog (cableado desde esta etapa) o una interrupción externa.
El CPU de wasm está `delay` dentro de `vTaskDelay` y `busy` el resto. Cada sensor con modelo de
consumo (BME688, BMI270, BMM350, MPU‑6050) dice su estado según sus registros: el BME688 mide T, P
y H y después calienta durante su medición forzada. La página convierte los estados en corriente
con las cifras de las hojas de datos (`apps/web/src/features/emulator/power/power-meter.ts`); un
estado sin cifra cuenta tiempo pero no consumo. Un emulador del servidor (QEMU, Renode) todavía no
manda `power`. Pruebas: `avr/machine.test.ts` (fixture `SLEEP-WDT`) y `wasm/drivers.test.ts`.

El protocolo del emulador (`protocol.ts`) tiene desde la Etapa 14.6 el mensaje `i2c`
(`model`, `address`, `values`). La página pone el sensor en el bus antes de arrancar y le manda
cada valor del deslizador. Lo aceptan los dos motores del navegador (avr8js y la Pi); un emulador
del servidor lo ignora. Pruebas: `packages/sim-core/src/avr/worker.test.ts` (el sketch
`TWI-MPU6050` sigue al mensaje) y el navegador (UNO‑01 con ese sketch: de `accel 0 0 16384` a
`accel 8192 0 16384` al mover el deslizador a 0,5 g).

### La Raspberry Pi en el navegador (Etapa 14.3)

No se emula el chip ni Linux: se ejecuta el **programa Python del lab** en Pyodide (CPython
compilado a WebAssembly) dentro de un Web Worker (`apps/web/src/features/emulator/pi/`). El worker
habla el mismo protocolo que avr8js, así que el panel del emulador, la consola y las
comprobaciones automáticas de los labs guiados funcionan igual.

- **Archivos:** Pyodide 314.0.8 (npm `pyodide`, MPL‑2.0) y las ruedas de gpiozero y colorzero
  (BSD‑3‑Clause, `apps/web/vendor/pi/`, sha256 comprobados en el build) se sirven desde el propio
  sitio, en `pyodide/314.0.8/` (`apps/web/tools/pyodide/vite-plugin.ts`). No hay CDN. Se cargan
  solo cuando se ejecuta un programa de la Pi y el service worker los guarda después
  (`CacheFirst`, no en el precache). Pesan 13 708 574 bytes: `pyodide.asm.wasm` 9 597 892,
  `python_stdlib.zip` 2 545 550, `pyodide.asm.mjs` 1 250 259, `pyodide-lock.json` 119 077,
  `pyodide.mjs` 17 758 y las dos ruedas 178 038. Del clic en «Ejecutar» a «Corriendo» pasan unos
  2,0 s con el servidor de desarrollo y 2,4 s con el build, en Chromium de Playwright con la
  caché vacía.
- **Pines:** `firmlab_pi.py` instala `MockFactory(revision, pin_class=BridgePin)`. Es la fábrica
  de pines simulados de gpiozero (sección «Mock pins» de
  https://gpiozero.readthedocs.io/en/stable/api_pins.html). `BridgePin` hereda de `MockPWMPin` y
  avisa a la página cada vez que cambia una salida. La revisión es `c04170` para la Pi 5 (código
  nuevo: 4 GB, Sony, BCM2712, tipo 0x17) y `902120` para la Zero 2 W (la que trae gpiozero).
  Los botones de la interfaz llegan a los pines de entrada con `drive_low()`/`drive_high()`.
- **Entradas mientras el programa corre:** `time.sleep` se reemplaza por una espera con JSPI
  (`pyodide.ffi.run_sync`). Mientras Python espera, el worker recibe los mensajes de la página y
  después los aplica. Un bucle que solo lee una entrada también cede cada 20 ms. Chromium y
  Firefox 159 tienen JSPI. **Sin JSPI (Safari, Etapa 15.3)** el panel lo detecta
  (`features/emulator/pi/jspi.ts`: `WebAssembly.Suspending` y `WebAssembly.promising`), muestra
  «La simulación de Raspberry Pi necesita Chrome, Edge o Firefox; en Safari puedes leer y editar
  el código» y desactiva «Ejecutar»; el editor sigue funcionando. Probado con `jspi.test.ts`,
  `EmulatorPanel.test.tsx` y en Chromium sin JSPI (quitado al cargar la página) a 1280 y 390; no
  se probó en un Safari real.
- **Detener (Etapa 15.3):** primero pide y después corta. La página envía el mensaje `stop`
  del protocolo y deja de escuchar al worker; Python termina como con Ctrl+C (`KeyboardInterrupt`,
  así que un `finally` o un `except KeyboardInterrupt` del alumno se ejecutan), el worker responde
  con un `status` y recién entonces `workerSocket` lo cierra con `worker.terminate()`; si no
  responde en 1 s, lo cierra igual. Un bucle que nunca duerme también se entera: `firmlab_pi.py`
  vigila los saltos hacia atrás con `sys.monitoring` (herramienta 4, evento `JUMP`; los saltos
  hacia delante se apagan donde ocurren) y cada 20 ms deja entrar los mensajes. Como una
  excepción lanzada desde un callback de `sys.monitoring` se salta los `try` del propio bucle
  (CPython 3.14, comprobado), la interrupción se lanza en la línea siguiente del bucle con un
  `settrace` de un solo uso. Esto quitó el `uncaught exception: undefined` que Firefox escribía
  en la consola al cortar un bucle sin pausas (cortar un worker en medio de WebAssembly); queda
  el aviso de Firefox sobre la instrucción `try` de WebAssembly, que viene de la compilación de
  Pyodide. No se usa el búfer de interrupción de Pyodide porque necesita `SharedArrayBuffer`, es
  decir cabeceras COOP/COEP en todo el sitio. Reiniciar vuelve a ejecutar el programa en un
  worker nuevo.
- **Sensores:** los modelos de `packages/sim-core/src/sensors`, los mismos que lee avr8js:
  - `serial` (T3.6) reemplaza a `pyserial`: `read`, `readline`, `read_until`, `write`, `in_waiting` y
    `timeout`, en el tiempo simulado del programa; al otro lado está la placa que el proyecto conecte;
  - el `smbus2` falso (`i2c_rdwr`, `read_byte_data`, `read_i2c_block_data`…) usa el `I2cBus`, con
    el TMP102, el MPU‑6050 y el ID del BME280;
  - el `spidev` falso (`xfer2`) usa el `Mcp3008`;
  - un dispositivo que no responde lanza `OSError` 121, como en la Pi.

  Los dos módulos están escritos aquí, sin copiar código de esos paquetes. No hay `RPi.GPIO`,
  `lgpio`, 1‑Wire ni Sense HAT porque ningún lab los usa.
- **Nivel 1, límites:** no hay hilos. `blink()`, `pulse()`, `source`/`values` y `when_held`
  lanzan un error que lo explica. Tampoco hay red: los sockets, SocketCAN y `http.server` no
  funcionan. NumPy no viene en el paquete npm de Pyodide. Por eso **RPI‑24, RPI‑26, RPI‑27 y el
  gateway CAN** siguen marcados «hardware real», y desde la Etapa 15.3 cada uno dice en su
  cabecera por qué (`browserLimit` en `content/lessons/rpi.ts`): RPI‑24 y RPI‑27 abren sockets
  (un servidor TCP, un `http.server`) y una página no puede escuchar en un puerto; RPI‑26 necesita
  NumPy; el gateway usa SocketCAN. RPI‑26 ya corre: Pyodide 314.0.8 publica
  `numpy-2.4.6-cp314-cp314-pyemscripten_2026_0_wasm32.whl` (2 960 568 bytes, BSD‑3‑Clause y
  otras permisivas, sha256 `a292c1f5…7fabdf` en su `pyodide-lock.json`), que se sirve junto
  a las otras ruedas con carga diferida (solo si el programa importa numpy).
- **Pruebas:**
  - `apps/web/src/features/emulator/pi/pi-board.test.ts` (el puente de pines, el I²C del
    TMP102 y el SPI del MCP3008);
  - `pi-engine.test.ts`, con el Pyodide real en Node: el LED y el PWM, un botón que llega a
    mitad de la ejecución, smbus2 y spidev, RPI‑25 tal cual con `sys.stdin` y SQLite, y el error
    con la línea del alumno.

  En el navegador (Playwright, Chromium a 1280 y 390, y Firefox a 1280, con toda la red fuera de
  `localhost` cortada):
  - RPI‑22 guiado pasa su comprobación automática;
  - el botón GPIO2 enciende el LED de GPIO17 desde Python;
  - el MPU‑6050 por smbus2 sigue al deslizador;
  - Detener corta un `while True` con y sin `sleep`.

Dónde corre cada placa lo dice `simulationSupport(board)` (`apps/web/src/domain/simulation-support.ts`, Etapa 13.8): mira el `emulator` del pack de placa y, si no hay, el motor que el registro chip → motor da a su microcontrolador. La web lo muestra en la página de la placa, en el paso Firmware del alta de placas y en Proyectos. Detalle en [agregar-una-placa.md](agregar-una-placa.md).

### Investigación: ESP32‑S3 en QEMU, Renode y las Raspberry Pi (2026‑12‑08)

- **QEMU de Espressif (ESP32‑S3).** La tabla «Supported features» de
  `espressif/esp-toolchain-docs/qemu/README.md` marca ❌ en el S3 para I2C, GP SPI, GPIO matrix /
  IOMUX, LEDC, RMT, I2S, Wi‑Fi, Bluetooth y USB. Marca ✅ para UART, Timer Groups, SysTimer, eFuse,
  NOR flash, PSRAM QPI/OPI, GDMA, TWAI/CAN y las de cifrado. No tiene fila para el ADC (nuestro parche `0003` modela las lecturas sueltas). Nuestro
  parche `edu` agrega GPIO, LEDC y RMT. Un sensor I²C en el S3 exige modelar el controlador
  I²C del chip en QEMU: un parche nuevo en C (GPL), de tamaño parecido al de LEDC. **Hecho en la
  Etapa 27**, con SPI. La página aclara que Espressif no da soporte para
  QEMU.
- **Renode (STM32G474).** I2C1 ya está (modelo del F7) con el BME280 de Renode. Renode trae
  otros sensores I²C de serie, pero **no está verificado** cuáles corren con la HAL del G4 en esta
  plataforma. Cada uno se agrega en el `.repl` y se prueba con un lab, como ST‑25.
- **Etapa 16.3: los sensores de los bloques en NUCLEO y en el ESP32‑S3 (estimación de entonces).** **Hecho
  en la Etapa 27** por otro camino: los dos emuladores hablan con el mismo servidor de dispositivos.
  - *NUCLEO (Renode).* Renode acepta periféricos en C# que se compilan al cargar el `.repl`
    (`include @archivo.cs`) con la interfaz `II2CPeripheral` (`Write(byte[])`, `Read(int)`).
    Portar `RegisterDevice` y los cuatro modelos a C# son unas 4–6 h, más 1–2 h para que el
    puente lleve el mensaje `i2c` (valores del deslizador) al monitor de Renode y un lab ST que
    use el driver. Con eso la prueba de oro correría también en el G474. No se hizo en la Etapa
    16 por tiempo: los modelos quedarían duplicados en dos lenguajes, y conviene decidir antes si
    se mantienen así o si Renode los pide por socket al runner.
  - *ESP32‑S3 (QEMU).* Hace falta primero el controlador I²C del S3 en QEMU (registros, la lista
    de comandos `COMD0..7`, FIFO e interrupciones), que Espressif no modela: un parche en C de
    2–4 días, más el puente por socket hacia los modelos de sim-core (1 día). Supera con creces
    la hora que la Etapa 16 permitía: se hizo en una etapa aparte, la 27.
- **Raspberry Pi: mock de Python.** gpiozero trae `MockFactory`, que se elige con
  `GPIOZERO_PIN_FACTORY=mock` o `Device.pin_factory = MockFactory()`. Tiene estas clases:
  - `MockPin`: entradas con `drive_low()`/`drive_high()` y salidas por `state`;
  - `MockPWMPin`: el duty en `state`, según la documentación general de `Pin.state`; para el mock
    **no está verificado**;
  - `MockTriggerPin`: un sensor de distancia con su eco;
  - `MockSPIDevice`: el lado esclavo de un SPI simple, como un MCP3xxx.

  La documentación no menciona I²C. Fuente: gpiozero.readthedocs.io/en/stable/api_pins.html. Sirve
  para los labs RPI‑2x en Python (GPIO, PWM, SPI con MCP3008), es liviano y no emula Linux.
- **Raspberry Pi: QEMU.** QEMU emula `raspi0`, `raspi1ap`, `raspi2b`, `raspi3ap`, `raspi3b` y
  `raspi4b`. Tiene GPIO, SPI, I²C (BSC) y UART, pero no PWM. No hay máquina para la Pi 5 (BCM2712)
  ni para la Zero 2 W. Fuente: qemu.org/docs/master/system/arm/raspi.html. `raspi3b` comparte el
  Cortex‑A53 con la Zero 2 W (RP3A0), pero:
  - es otra placa;
  - arranca un Linux completo, con su imagen y minutos de arranque;
  - no tiene ningún modelo de sensor conectado a sus pines.
- **Recomendación:** empezar por el mock de gpiozero para las dos Pi.
  QEMU `raspi3b` queda para cuando haga falta el Linux entero (nivel 2, pendiente).
  **Hecho en la Etapa 14.3** como nivel 1: el mock corre en el navegador con Pyodide, no en el
  runner. Ver «La Raspberry Pi en el navegador».

## Verificación (2026-12-04)

- **`make runner-test RUNNER_DOCKER_TESTS=1`: 40/40.** Incluye:
  - ST‑26 compilado devuelve el eco en Renode;
  - un error de compilación se informa con su línea en `main.c`;
  - `02-led` compilado corre en QEMU y su PWM pasa a duty 1 con el comando `on`;
  - la imagen factory que arma el runner es idéntica byte a byte a la de pioarduino.
- **En Chrome a 1280 y 390 px, con `make web` y sin errores de consola ni scroll horizontal:**
  - lección 02: el LED de la protoboard sigue el fade del PWM; `off` lleva GPIO4 a 0 % y el WS2812 de GPIO48 aparece;
  - ST‑26: el banner de la HAL y el eco de lo escrito en el monitor;
  - ST‑21: PA6 recorre 25/50/75 % a 1 kHz, un paso por segundo.

## Lo que falta de la Etapa 6

- **6a.** Están verificados UART, timers (LEDC y TIM3 PWM) y FreeRTOS, porque los labs Arduino corren sobre él. No se verificó NVS; el FDCAN de la NUCLEO, sí (C3.11). Los labs ESP‑IDF (`idf`) todavía no entran en el runner.
- **6c.** Hecho en la Etapa 27 para el ESP32‑S3 en QEMU: los sensores I²C (BMI270, BME688, BMM350,
  FXL6408) y las piezas SPI (ST7789, RC522, MCP3008) corren en el servidor de dispositivos; desde
  C3.5, también la microSD, y el SPI con DMA. En la NUCLEO (Renode, Etapa 27B), I2C1 y SPI1 llevan al
  mismo servidor: el BME688 (ST‑25, STA‑04) y las tres piezas SPI (STA‑05). Faltan el DMA de I²C y
  SPI.

## Anexo: por qué QEMU, Renode y avr8js

Dos pruebas con firmware real decidieron los motores antes de construir el runner.

### ESP32‑S3 en QEMU y STM32G474 en Renode (2026‑12‑03)

Para repetirlas: `make bootstrap` una vez y luego `make spike-qemu LAB=01-hello`,
`make spike-qemu LAB=02-led` y `make spike-renode`. Todo corre sin red.

**QEMU de Espressif** (`esp-develop-9.2.2-20261109`, `-machine esp32s3`), con el mismo
`firmware.factory.bin` que se flashea en la placa, rellenado a 16 MB:

| Prueba | Resultado |
|---|---|
| Arranque (ROM → bootloader → app, Arduino‑ESP32 3.x / IDF 5.5.5) | ✅ ~1,7 s de tiempo emulado |
| UART0 y entrada serie | ✅ salida completa; los comandos responden igual que en la placa |
| `01-hello` | ✅ chip, núcleos, flash, heap y SDK; ⚠️ MAC en ceros (eFuse vacío) |
| PSRAM octal (módulo N16R8) | ❌ QEMU solo emula PSRAM quad; el firmware sigue sin ella |
| LEDC | ⚠️ no falla, pero el PWM no se puede observar |
| RMT (LED WS2812) | ❌ se bloquea para siempre |

De ahí salió el parche `edu`: RMT que completa la transmisión, y LEDC y GPIO observables por un socket.

**Renode 1.17.1**, que no trae el G474: una plataforma compuesta con modelos existentes (Cortex‑M4F,
NVIC, flash, SRAM, USART del F7, GPIO y el LED de PA5) y un blinky en C con acceso a registros. Cargó
el ELF, imprimió por USART2 y registró cada cambio del LED a la primera. El tiempo es virtual, no
exacto al ciclo: los labs de temporización usan timers, no bucles. Por eso se siguió con la
NUCLEO‑G474RE y la plataforma crece por periférico (RCC con banderas de «ready», EXTI, SysTick, TIM,
ADC, I²C, FDCAN).

### Arduino Uno: QEMU `arduino-uno` frente a avr8js (2026‑12‑06)

QEMU 10.0.13 (`qemu-system-avr -machine arduino-uno`) y avr8js 0.21.1, con los cinco `.hex` de
UNO‑01…05 (`packages/sim-core/fixtures/uno`):

| Lab | QEMU `arduino-uno` | avr8js |
|---|---|---|
| UNO‑01 parpadeo | se queda en «LED on»: `delay()` nunca termina | parpadea a 1 Hz |
| UNO‑02 comandos | responde, pero «uptime 0 s» | responde y cuenta el tiempo |
| UNO‑03 PWM en D9 | «pwm modes are unsupported» | 490 Hz con el duty del fade |
| UNO‑04 botón en D2 | no lee el puerto D | lee el botón |
| UNO‑05 ADC en A0 | siempre 0 | lee el deslizador |

La causa común: QEMU no implementa el Timer0, con el que Arduino mide `millis()` y `delay()`, ni el
ADC, ni la lectura de los puertos, ni el PWM. Por eso el Uno corre en avr8js, en el navegador, y el
servidor solo compila. avr8js también corre en Node, si algún día hiciera falta en el servidor.

## Paso a paso con GDB (línea P, P7.3)

**Pregunta:** ¿puede el alumno detener la ESP32‑S3 emulada en una línea, avanzar de a una y mirar sus variables, y cuánto
cuesta? **Prueba:** `sh tools/gdb-probe/run.sh`, con un solo lab (ESPA‑01), el GDB 17.1 de Espressif que PlatformIO ya baja y
QEMU con su servidor de GDB, sin red. Medido el 2026‑12‑26 en el computador del autor:

| Qué | Resultado |
|---|---|
| Conectar, poner un punto en `loop()` | 22 a 33 ms y 3 ms |
| Llegar a `loop()` desde el encendido (dos corridas) | 0,25 y 0,36 s sin `-icount`; 5,3 y 5,9 s con `-icount shift=2,sleep=off`, el modo del curso |
| Avanzar una línea | de 1 a 53 ms (un `delay(500)` dura 0,5 s sin `-icount`) |
| Variables, pila, llamar a `millis()` | de 0 a 8 ms |
| Memoria: GDB / QEMU | 30 MB / 56 MB |
| Disco: el programa de GDB / el ELF con símbolos de un lab | 15 MB / 6,8 MB |

**Funciona y es barato.** Lo que se vio que hay que resolver antes de darlo a un alumno:

- El compilador optimiza (`-Os`): el punto de la línea 37 se detuvo en la 16, dentro de `led()`, porque la copió ahí. Hace falta
  compilar con `-Og`, que cambia los tiempos.
- Al terminar `loop()`, «siguiente» entra al código de Arduino (`loopTask`). Hay que volver solo al archivo del alumno.
- El runner guarda el binario y borra el ELF. Tendría que guardarlo, con el mismo plazo.
- Con el programa detenido, el servidor de dispositivos también debe esperar. No se probó con sensores.

**Decisión:** queda para una línea propia y no se integra ahora. Toca cuatro piezas a la vez (el protocolo, el puente, la imagen del
emulador y el editor), y su valor está en la página, no en GDB. El camino medido es: GDB dentro del contenedor del emulador,
manejado por el puente con su interfaz de máquina, y solo cuatro órdenes hacia la página (punto, seguir, avanzar, mirar). Nunca
texto libre: GDB puede correr comandos del sistema. GDB es GPL‑3.0 y correría como proceso aparte, igual que QEMU.
