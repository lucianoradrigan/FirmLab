# Fidelidad de la simulación de sensores (Etapa 18)

*Para docentes.* FirmLab no tiene los chips: simula sus registros. Desde la Etapa 18 también simula
**cuánto tardan** las cosas, con los tiempos que se midieron en una placa real. Así, un driver que
no espera falla en FirmLab como falla en la placa, y el registro de transacciones I²C muestra por qué.

Los tiempos fueron medidos por Luciano Radrigan en una IM-V2 de InertialMetrics. Licencia
CC-BY-4.0 (decisión D3). Están en `packs/components/<sensor>/timing/chip-a.json`.

## Qué se simula con tiempos reales

Con **Tiempos reales** (el modo por defecto en los labs guiados y en Proyectos, decisión D6):

| Sensor | Qué hace el modelo | Tiempo medido (mediana) |
|---|---|---|
| BME688 | Después del reinicio responde su dirección, pero lee 0 hasta volver | 0,22 ms |
| BME688 | La medición forzada: `measuring` mientras tanto, después `new_data_0`. Si se lee antes, quedan los datos de la medición anterior | 16,1 ms sin calefactor; 118,9 ms con 300 °C durante 100 ms (escala con `gas_wait`) |
| BME688 | La primera medición con calefactor después de un reinicio trae `heat_stab_r = 0` | — |
| BMI270 | No reconoce su dirección (NACK) después del reinicio | 1,8 ms |
| BMI270 | `INTERNAL_STATUS` vale 0 hasta aceptar el archivo de configuración | 9,8 ms |
| BMI270 | El primer dato del acelerómetro y del giroscopio después de encenderlos; luego, uno por período. `drdy` se borra al leer los datos | 44,1 ms, 54,3 ms y 10,0 ms a 100 Hz |
| BMM350 | NACK después del reinicio | 2,05 ms |
| BMM350 | Una palabra de la OTP está lista (`cmd_done`) | 0,27 ms |
| BMM350 | La PMU queda ocupada después de un *bit reset* o de un *flux guide reset*: un comando enviado mientras tanto se pierde | 12,5 ms y 16,7 ms |
| BMM350 | El primer `drdy` en modo normal; luego, uno por período, que se borra al leer | 18,1 ms y 10,0 ms a 100 Hz |
| Todos | Cada transacción I²C cuesta su tiempo en el bus: 10 bits (inicio y dirección), 9 por byte y 1 de parada, a la velocidad que configuró el programa | 100 o 400 kHz |
| Todos (ESP32, WebAssembly) | Cada transacción cuesta además el software del driver de ESP-IDF (Etapa 21.5) | 108 µs |
| ESP32 (WebAssembly) | `vTaskDelay(n)` termina en el n-ésimo cambio de tick: dura entre n−1 y n ticks según cuándo se llame, como en FreeRTOS (Etapa 21.5) | tick de 10 ms |
| BMA530 (IM-V2) | Solo su identidad: responde en 0x18 y su ID (registro 0x00) es 0xC2 (Etapa 21.5) | — |

Con **Tiempos ideales** todo ocurre al instante, como antes de la Etapa 18. Sirve para comparar.

## Qué no se simula

- **Clock stretching, arbitraje ni ruido eléctrico.** El bus es ideal: solo cuenta los bits.
- **Los huecos del controlador entre transacciones, fuera de la ESP32.** En la ESP32 (motor
  WebAssembly) cada transacción cuesta 108 µs de driver desde la Etapa 21.5, sacados de la subida del
  archivo del BMI270: 256 transacciones, 228,9 ms en la placa y 201,3 ms con solo el cable. avr8js,
  Pyodide y los Pi no lo cobran. En QEMU y Renode corre el driver de verdad.
- **La variación entre chips y entre temperaturas.** Por defecto se usa la mediana. Con una semilla,
  cada paso dura un valor entre p10 y p90 (`timingContext({ seed })` en sim-core), pero la interfaz no
  la usa todavía.
- **Otros chips.** El FXL6408 responde al instante: no tiene esperas propias, solo las del bus. Los
  modelos sin medir (MPU-6050, TMP102, MCP3008) no tienen tiempos.
- **avr8js:** desde la línea T cada byte del I²C cuesta sus 9 bits en ciclos de la CPU, al SCL que dan
  TWBR y el prescaler (hoja de datos DS40002061B, 22.5.2): 1440 ciclos a 100 kHz, más los 82 que
  tarda la interrupción de Wire. Inicio y parada cuestan 1 bit cada uno. Con «Tiempos ideales», nada.
- **QEMU y Renode:** usan estos mismos modelos y tiempos desde la Etapa 27, por el servidor de
  dispositivos de sim-core y con el tiempo virtual del emulador. No se simulan el DMA de I²C ni, en Renode, el de
  SPI; la IRQ del RC522 llega en la NUCLEO hasta 1 ms tarde. En Renode, el BMI270, el BMM350 y el FXL6408 no se han probado con
  un lab. Ver la [comparativa de tres vías](#comparativa-de-tres-vías-placa-webassembly-qemu-y-renode-etapa-27).

## La línea UART

Dos lados sin reloj común (`packages/sim-core/src/serial/uart-line.ts`). Quien envía dibuja la onda con
su tiempo de bit; quien recibe la muestrea con el suyo como el USART del ATmega328P (DS40002061B, 20.8):
16 u 8 muestras por bit y gana la mayoría de las tres del centro. **Ningún error se sortea.**

| Qué | Valor en el simulador | De dónde sale |
|---|---|---|
| Desvío que aguanta, 8N1, 16 muestras, tramas seguidas | De −5,2 % a +4,5 %; falla en −5,3 % y +4,6 % | La hoja tabula +4,58 / −4,54 % (tabla 20-2). Del lado lento aguanta algo más: el límite de la tabla supone el peor caso de cada redondeo |
| `Serial.begin(115200)` en la Uno | 117 647 baudios (+2,1 %) | Registros UBRR0 y U2X0; tabla 20-7 |
| Bytes sin leer | ATmega328P 3, STM32G474 8, ESP32-S3 128 | DS40002061B 20.7.4; STM32CubeG4 `RX_FIFO_DEPTH`; ESP-IDF `SOC_UART_FIFO_LEN` |

- **Quién dice su velocidad:** la Uno (avr8js), la NUCLEO (Renode, USART2) y el `pyserial` de la Pi.
  La consola de la ESP32‑S3 en QEMU no la dice: ahí el monitor lee siempre bien y lo dice. Su segundo
  puerto y el de la NUCLEO, los que se unen con otra placa, sí (C3.2).
- **Entre placas** (Proyectos: la Uno, las Raspberry Pi, la ESP32‑S3 y la NUCLEO) los bytes, su orden y los errores de formato
  son los de la línea. El instante no: cada motor tiene su reloj, y el desfase se muestra.
- **No se simula:** el desborde dentro del chip (avr8js entrega el byte siguiente cuando hay lugar; solo
  el panel lo muestra), el control de flujo RTS/CTS, el auto-reset de la Uno al abrir el puerto USB, ni
  los niveles de 5 V contra 3,3 V (los avisa la revisión del cableado).

## RS‑485 y CAN

Son **modelos didácticos, no emulaciones**: no corre ningún programa. Aparte, BUS‑02 trae STA‑07, que sí corre en
Renode con dos FDCAN: muestra los filtros y las interrupciones, no el arbitraje, los tiempos ni los errores. Las reglas salen de las normas; los
casos sin respuesta única muestran siempre el peor.

| Qué | En el simulador | De dónde sale |
|---|---|---|
| Un driver, ninguno, dos de acuerdo o dos en choque | Cuatro estados del par, instante a instante | TI SLLA272D, secciones 3 y 7 |
| Silencio antes de contestar | 3,5 caracteres de 11 bits; 1,75 ms sobre 19 200 baudios | Modbus over Serial Line V1.02, 2.5.1.1 |
| Trama de CAN | 11 bits de identificador, relleno tras cinco bits iguales, CRC de 15 bits y ACK | CAN 2.0 (Bosch, 1991), parte A, 3.1.1 y 5 |
| Contadores de errores | +8 por falla y −1 por éxito; pasivo desde 128 y fuera del bus desde 256; un nodo solo no pasa de 128 | Parte A, 7 (reglas 1, 3, 7 a 10 y su nota) |

- **Peor caso fijo:** un par libre sin polarizar se lee como 0, y en un choque gana el driver que no
  debía estar. En la mesa, eso cambia de un momento a otro.
- **No se simula:** reflexiones, largo del cable, ruido, tiempos de bit y sincronización, tramas remotas o
  de sobrecarga, identificadores de 29 bits, CAN FD ni la vuelta de un nodo que salió del bus.

## El motor y los sistemas (Línea T, T2 a T2d)

El eje es un sistema de primer orden con roce y carga (`packages/sim-core/src/parts/dc-motor-dynamics.ts`,
y las plantas de `systems/`). Sirve para ver rampas, inercia, freno y control; **no para dimensionar**.

- **Ilustrativo:** la velocidad en vacío, las constantes de tiempo, las corrientes y las masas. Cada lab
  lo dice. De la hoja de datos salen la tabla de verdad del TB6612FNG y los límites de tensión.
- **No se simula:** el par resistente real de una reductora, la temperatura, el ruido eléctrico, la
  caída de la alimentación al arrancar un motor (salvo en los labs que la tratan) ni el juego mecánico,
  salvo donde el lab lo nombra.
- **El robot equilibrista (SYS‑13)** es un péndulo invertido en un plano: no gira, su reductora no tiene
  juego y el motor responde a cualquier ciclo de PWM. Uno real necesita otras ganancias.
- **Límite medido:** el lector de encoder del Uno sigue 80 000 flancos por segundo sin perder ninguno;
  a 100 000 perdió 58 de 50 000.

## La radio (Línea T, T4)

El modelo está en [iot.md](iot.md#enlaces-por-distancia-y-mapa-de-radio-línea-t-etapa-t4). Potencia y
sensibilidad son de la hoja de datos; la pendiente de la curva de pérdidas, la ganancia de los paquetes
cortos y el umbral de captura son **ilustrativos**, y las normas que no se abrieron dicen «por
verificar». Los exponentes de cada entorno son típicos: ningún número se midió con radios. En los
escenarios, los relojes de los nodos no se corren entre sí: dos que parten juntos chocan siempre, que
es el peor caso; en la mesa las colisiones van y vienen.

## Cómo se midió

El banco de pruebas del proyecto (privado) repitió cada paso 10 veces en
la IM-V2, con I²C a 400 kHz. Para cada paso guardó:

- la mediana;
- p10 y p90 (interpolación lineal);
- si el chip da NACK durante el paso;
- si el dato listo se borra al leer.

El formato es el 2 del contrato banco–plataforma (§5.6) y se valida con `SensorTimingSchema`
(pack-schema).

## Qué tan cerca está (veredicto D2)

La prueba `apps/web/src/features/sensors/timing-fidelity.test.ts` repite cada paso en la simulación
con las mismas transacciones que el banco. Busca el final mirando el modelo cada 5 µs: las medianas
del banco ya incluyen una vez la latencia de su propio sondeo, y no hay que sumarla otra vez.

Criterio D2 para tiempos: **bueno** si queda dentro de ±10 %; **aceptable** dentro de ±25 %.

| Sensor | Paso | Medido (ms) | Simulado (ms) | Diferencia | Veredicto |
|---|---|---|---|---|---|
| bme688 | reset_a_respuesta | 0,223 | 0,225 | +0,9 % | bueno |
| bme688 | medicion_forzada_sin_calentador | 16,068 | 16,070 | 0,0 % | bueno |
| bme688 | medicion_forzada_con_calentador | 118,86 | 118,860 | 0,0 % | bueno |
| bmi270 | reset_a_respuesta | 1,816 | 1,820 | +0,2 % | bueno |
| bmi270 | subida_config | 228,845 | 230,528 | +0,7 % | bueno |
| bmi270 | init_ok | 9,779 | 9,780 | 0,0 % | bueno |
| bmi270 | primer_dato_acc | 44,113 | 44,188 | +0,2 % | bueno |
| bmi270 | primer_dato_gyr | 54,258 | 54,332 | +0,1 % | bueno |
| bmi270 | primer_giro_distinto_de_0 | 54,571 | 54,332 | −0,4 % | bueno |
| bmi270 | periodo_drdy | 9,986 | 9,986 | 0,0 % | bueno |
| bmm350 | reset_a_respuesta | 2,051 | 2,048 | −0,2 % | bueno |
| bmm350 | otp_palabra | 0,269 | 0,270 | +0,4 % | bueno |
| bmm350 | bit_reset | 12,495 | 12,495 | 0,0 % | bueno |
| bmm350 | flux_guide_reset | 16,741 | 16,740 | 0,0 % | bueno |
| bmm350 | normal_a_drdy | 18,067 | 18,065 | 0,0 % | bueno |
| bmm350 | periodo_drdy | 9,955 | 9,955 | 0,0 % | bueno |

Casi todos coinciden porque el modelo usa la mediana medida. La prueba asegura que **siga siendo así**
cuando se cambie el modelo. Los pasos que salen de una cuenta son:

- con calefactor: la medición sin calefactor, más `gas_wait` y el resto medido;
- la subida del archivo: el tiempo de los bits más el del driver por transacción (Etapa 21.5; antes
  era «aceptable», −11,3 %);
- los períodos: escalados por el ODR.

Esos pasos son los que realmente ponen a prueba el modelo.

## Las pruebas doradas

El mismo driver se prueba con sus esperas y sin ellas:

| Motor | Con esperas (modo real) | Sin esperas (modo real) | Modo ideal |
|---|---|---|---|
| WebAssembly (drivers en C de los bloques) | BME688, BMI270 y BMM350 leen bien | `bme688-no-wait`: la primera lectura sale de registros vacíos y luego cada lectura llega con una medición de atraso. `bmi270-no-wait`: NACK durante el reinicio y el arranque falla | Las dos versiones leen bien |
| avr8js (sketch de oro con los cuatro bloques) | Todos arrancan y leen; el BME688 se sondea mientras mide | — (haría falta compilar con `make uno-gold`) | Todos leen, sin sondeos |
| Pyodide (Python con smbus2) | El bloque `bme688-smbus` lee bien; la medición dura 119 ms en `time.monotonic()` | Una lectura sin esperar da `[0, 0, 0]`; leer el BMI270 durante el reinicio da `OSError 121` | Todo al instante |

Los labs SEN-01…05 y RPI-BME tienen un paso sobre esperar el dato. Su comprobación automática
exige **Tiempos reales**.

## Validación en la placa (Etapa 21)

El 2026-12-17 los labs SEN-01…05 corrieron en una IM-V2 y en FirmLab (`main` en `6f143a1`, modo
real), con el mismo `example/main.c` de cada bloque y un registro de cada transacción I²C en los dos
lados. Tick de FreeRTOS: 100 Hz en los dos.

| Lab | Secuencia I²C igual | Esperas (bueno / aceptable / pobre) | Valores |
|---|---|---|---|
| SEN-01 escaneo | 111 de 112 | — | la placa tiene además el BMA530 en 0x18 |
| SEN-02 BME688 | 117 de 118 | 100 / 0 / 2 | 18 de 18 dentro del rango del modelo medido |
| SEN-03 BMI270 | 424 de 424 | 206 / 1 / 1 | no concluyente: la placa se movió durante la prueba |
| SEN-04 BMM350 | 144 de 144 | 40 / 32 / 2 | medias a 1–4 µT del modelo |
| SEN-05 FXL6408 | 42 de 42 | 15 / 0 / 0 | igual que FirmLab |
| SEN-02 sin esperas | 34 de 34 | 9 / 0 / 2 | la primera lectura sale mal en los dos lados |
| SEN-03 sin esperas | 4 de 4 | — | falla igual en los dos lados: NACK tras el reinicio |

Lo que la validación encontró y la Etapa 21.5 corrigió:

- Las esperas «pobres» eran todas de un tick: en la placa `vTaskDelay(1)` duró de 1,9 a 8,1 ms, y
  FirmLab siempre esperaba el tick entero. Ahora el motor WebAssembly respeta la fase del tick, y
  `delay_ms(ms)` de `firmlab-i2c` pide los ticks de `ms` hacia arriba más uno, para esperar **al
  menos** `ms` en la placa y en FirmLab. Con el tick de 1 kHz del proyecto generado, la espera de
  2 ms tras el reinicio del BMI270 podía durar menos que sus 1,8 ms de NACK.
- El BMA530 de 0x18 ya está en el bus simulado de la IM-V2.
- La subida del archivo del BMI270 cobra el tiempo del driver (arriba).
- `firmlab-i2c` ya no guarda el lugar de una dirección que no responde (la tabla es de 8
  dispositivos), y con la tabla llena devuelve `SENSOR_ERR_FULL`.
- El BMM350 sondea su PMU tras cada comando en vez de esperas fijas: un comando enviado con el PMU
  ocupado se pierde.

Esas correcciones todavía no se validaron en la placa: la tabla es la de `6f143a1`.

### Comparativa de tres vías: placa, WebAssembly, QEMU y Renode (Etapa 27)

Con la Etapa 27 los mismos labs corren también con el firmware entero en QEMU, contra los mismos
modelos (el servidor de dispositivos de sim-core). Los registros de la placa son los de arriba, de
`6f143a1`. Los de WebAssembly y QEMU son del código de la Etapa 27, en modo real.
`tools/qemu/registro.py` graba el registro de QEMU con el formato del banco, y se compara con la
misma herramienta y el mismo veredicto D2. Cada par se compara sobre las transacciones del más corto.

| Lab | Secuencia: placa ↔ WebAssembly | Esperas WebAssembly (bueno / aceptable / pobre) | Secuencia: placa ↔ QEMU | Esperas QEMU (bueno / aceptable / pobre) |
|---|---|---|---|---|
| SEN-01 escaneo | 112 de 112 | — | 112 de 112 | — |
| SEN-02 BME688 | 89 de 99 | 7 / 0 / 64 | 126 de 135 | 93 / 12 / 2 |
| SEN-03 BMI270 | 504 de 504 | 245 / 0 / 3 | 468 de 468 | 225 / 2 / 3 |
| SEN-04 BMM350 | 163 de 168 | 56 / 0 / 34 | 156 de 174 | 49 / 0 / 34 |
| SEN-05 FXL6408 | 60 de 60 | 24 / 0 / 0 | 52 de 52 | 20 / 0 / 0 |
| SEN-02 sin esperas | 46 de 46 | 13 / 0 / 2 | 43 de 43 | 12 / 0 / 2 |
| SEN-03 sin esperas | 4 de 4, 2 NACK como la placa | — | 4 de 4, 2 NACK como la placa | — |

**La prueba «sin esperas» falla igual en las tres:**
- el BMI270 da NACK dos veces tras el reinicio y el lab termina en `BMI270: error -1`;
- la primera lectura del BME688 sale de registros vacíos (`T=-130.33 C` en QEMU) y después cada
  lectura llega con una medición de atraso.

Veredicto D2 de las esperas que dependen del sensor: **bueno** en los tres motores. Esto incluye el
segundo de los bucles, la medición del BME688 con calefactor y los 100 ms del BMI270 en sus datos.
Las esperas «pobres» son todas de `delay_ms`:
- el registro de la placa es anterior a la Etapa 21.5, que cambió `delay_ms` a «al menos `ms`»;
- la placa corrió con tick de 100 Hz;
- WebAssembly simula 100 Hz con la fase del tick;
- QEMU corre la Arduino‑ESP32, que trae FreeRTOS a 1000 Hz (no se cambia sin recompilar el
  framework).

Por ejemplo, la espera de 10 ms antes de leer la calibración del BME688:

| | Placa (`6f143a1`, 100 Hz) | WebAssembly (100 Hz) | QEMU (1000 Hz) |
|---|---|---|---|
| Duración | 1,9 ms (un tick parcial) | 19,5 ms (dos ticks) | 10,4 ms (`ms` + un tick) |

Un registro nuevo de la placa con el código actual cerraría esa diferencia. Queda pendiente: esta
etapa no usa la placa.

**Renode en la NUCLEO (Etapa 27B).** STA‑04 lleva el mismo driver del BME688 (`bme688.c` sin
cambios) sobre la Wire de STM32duino. Corre en Renode con `FirmLabI2C.cs` y el mismo servidor de
dispositivos. Se graba con `tools/qemu/registro.py STA-04` y se compara contra el SEN‑02 de la placa
con la misma herramienta. El `main` es otro: el del lab de la NUCLEO.

| Lab | Secuencia: placa ↔ Renode | Esperas Renode (bueno / aceptable / pobre) |
|---|---|---|
| STA‑04 ↔ SEN‑02 | 228 de 244 | 172 / 22 / 2 |
| STA‑04 sin esperas ↔ SEN‑02 sin esperas | 70 de 70 | 21 / 0 / 2 |

- **Veredicto D2:** bueno en las esperas que dependen del sensor, como en QEMU.
- **Las dos «pobres»:** son la espera de 10 ms antes de la calibración. Renode da 10,9 ms, porque
  `wire_delay` de STA‑04 pide `ms + 1` con el SysTick de 1 ms; la placa da 1,9 ms, por su tick de
  100 Hz.
- **Sin esperas:** falla igual que en la placa y en QEMU. La primera lectura sale de registros vacíos
  (`T=-130.33 C`) y las siguientes llegan con una medición de atraso.
- **El bus:** toma su tiempo de TIMINGR. STM32duino lo deja en 0x90E04B4D, unos 110 kHz con I2CCLK
  a 170 MHz.

Los tiempos de los pasos del chip (la tabla D2 de arriba) son los mismos en QEMU: el modelo es el
mismo y recibe el tiempo virtual del emulador. Lo que QEMU agrega es el bus real del controlador:
10 + 9·n + 1 bits a la frecuencia configurada, y el tiempo del driver `i2c_master`, que corre de
verdad (no es la constante de 108 µs del motor WebAssembly).

### A qué ritmo corren QEMU y Renode (C3.9)

Medido el 2026-12-25 en un Ryzen 5 5600X sin otra carga, con `python3 -m tests.measure_pace` en el
contenedor del runner: cuánto avanza `millis()` por segundo de reloj. Mediana de tres tramos de 5 s. Un
programa casi siempre espera en `delay(20)`; el otro calcula sin parar.

| Placa y programa | Se pide 1× | Se pide 2× | Se pide 4× |
|---|---|---|---|
| ESP32‑S3 (QEMU), espera | 1,00 | 2,01 | 3,93 |
| ESP32‑S3 (QEMU), calcula | 1,00 | 2,01 | 2,58 |
| NUCLEO (Renode), espera | 1,10 | 0,84 | 0,84 |
| NUCLEO (Renode), calcula | 1,01 | 2,01 | 2,39 |
| NUCLEO con una sola CPU, espera | **0,58** | 0,41 | 0,43 |
| NUCLEO con una sola CPU, calcula | 1,06 | 0,89 | 0,96 |

- **ESP32‑S3:** 2× se cumple; 4×, solo si el programa espera casi todo el tiempo.
- **NUCLEO:** Renode reparte su trabajo en dos hilos. Hasta esta medición tenía una CPU, como QEMU, y los
  labs que esperan con `delay()` corrían a poco más de media velocidad: ahora tiene dos. En un servidor los
  presets siguen fijando una por cupo (`RUNNER_EMULATOR_CPUS`).
- **Acelerar la NUCLEO** solo sirve si el programa calcula. El `delay()` de STM32duino no duerme la CPU: la
  hace preguntar la hora sin parar, y eso le cuesta a Renode más que calcular.
- El tiempo del programa sigue siendo coherente en todos los casos: lo que cambia es cuánto hay que esperar
  mirando. El 1,10 es de Renode corriendo libre a 1×. La página muestra el ritmo logrado junto al pedido.

### Límites conocidos

- **FIFO del BMI270.** No se simula. En la misma placa y sesión, la FIFO entrega a 99,17 Hz y el dato
  listo a 100,14 Hz: si un día se modela, cada uno lleva su tasa. Ningún bloque ni lab la usa.
- **BMA530.** Solo responde su identidad; no mide.
- **El PMU del BMM350 en modo normal.** En la placa queda ocupado ≈ 14,5 ms tras el comando; el
  modelo no lo marca ocupado (el driver no envía otro comando del PMU después).
- **La tabla de 8 dispositivos de `firmlab-i2c`.** Solo existe en la placa: el motor WebAssembly no
  tiene límite.
- **Tiempos del driver fuera de la ESP32.** Ver «Qué no se simula».
