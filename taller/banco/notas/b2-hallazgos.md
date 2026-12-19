# B.2 — Hallazgos del diagnóstico (2026-12-13)

Firmware: `firmware/diagnostico` (ESP-IDF 5.5.5, bloques de FirmLab en 42c3522). Registros en `crudo/diagnostico/*.log`.

## Medido en la placa
- ESP32-S3 (QFN56) rev v0.2, 2 núcleos, cristal 40 MHz, flash 16 MB quad 3,3 V, PSRAM 8 MB (octal, confirmada con `esp_psram_get_size`).
- USB: 303a:1001, USB-Serial/JTAG nativo.
- I²C (SDA 42, SCL 2, 100 kHz): 0x14 BMM350 (id 0x33), 0x18 **desconocido**, 0x44 FXL6408, 0x68 BMI270 (id 0x24), 0x76 BME688 (id 0x61; ojo: 0x76, no 0x77).
- FXL6408: responde; salidas IO0 (CS SD), 4, 6, 7 en alto, confirmadas por lectura (reg 0x05 = 0xD1).
- La flash original tenía la tabla de particiones de **Arduino-ESP32** (no la de Nebula). Respaldo completo en `crudo/respaldo/` (no versionado).

## Para la Parte C (bloques de FirmLab, sin modificar)
1. **bmi270 — reinicio:** tras `CMD_SOFT_RESET` el chip no hace ACK durante 2–4 ms (a 1 y 2 ms: error de bus; desde 4 ms: ok). El bloque espera 2 ms, así que `bmi270_init` falla de forma intermitente con `SENSOR_ERR_BUS`. Propuesta: esperar ≥ 5 ms o reintentar.
2. **bmi270 — giroscopio en 0 en la primera lectura:** `bmi270_read` solo mira `drdy_acc`; justo después de iniciar el giro aún no arranca y devuelve 0,0,0. Con 100 ms de espera el giro entrega ruido normal (±5 LSB). Propuesta: exigir también `drdy_gyr` (STATUS bit 6) o esperar el arranque del giro.
3. **bme688:** la primera medición tras `bme688_init` sale con `heat_stab=0` (gas inválido); desde la segunda, válida. No es un error; los ejemplos y la captura deben descartar la primera.
4. **bmm350:** el eje X crudo es ≈ −715 680 cuentas (≈ −5060 µT) de forma estable; Y y Z son plausibles. La conversión del bloque coincide con la API de Bosch, así que el valor viene del chip: campo fuerte cerca (imán/acero), sensor magnetizado o dañado. **Pendiente:** prueba girando la placa con el dueño.

## Pendiente de la B.2
- Identificar 0x18 (registros 0x00..0x02 = C2 30 1F, resto 0; no es LIS3DH/LIS2DW/SC7A20 ni MCP9808 por sus registros de identificación).
- Datos del dueño: diseño (KiCad/PDF/STEP), licencia, autores, fotos, LEDs y botones, batería, microSD.
- LED/botones (`blink`, `watch`), microSD (`sd`, solo con permiso), prueba de giro del BMM350.
- Armar `entregas/placas/im-v2/` y validarlo con `pack-schema`.

## Cruce con el extracto del datasheet (docs/claude/imv2-datasheet-extracto.md, uso interno)
- **Flash:** medido 16 MB (JEDEC 0x46/0x4018) y **quad** según el eFuse; el datasheet dice 32 MB y la foto un WROOM-2 (flash octal). Lo medido no calza con un N32R8V: ¿otro módulo, o la foto/datasheet no corresponden a esta unidad? Pendiente mirar la placa.
- **PSRAM:** 8 MB, funciona en modo octal (es PSRAM, no SRAM).
- **USB-C:** VID:PID 303a:1001, el USB nativo del S3 (GPIO19/20); no hay puente USB-serie.
- **0x18:** registro 0x00 = 0xC2, coherente con el CHIP_ID del **BMA530** que el datasheet pone en el I²C. Pendiente confirmarlo en la hoja de datos de Bosch.
- Seguridad adoptada: LoRa solo `RegVersion` (sin TX), relé sin carga, nada en la entrada de 12–24 V. El firmware ya deja en alto los CS de HX711 (IO4), LoRa (IO6) y termocupla (IO7).

## Pruebas de solo lectura (2026-12-13, logs 05 y 06)
- **BMA530 confirmado** en 0x18: CHIP_ID (0x00) = 0xC2 = «product identifier for BMA530» y dirección I²C por defecto 0x18, según la hoja de datos de Bosch BST-BMA530-DS000 (registro 0x00 y sección de I²C). No hay bloque en FirmLab: solo se identifica.
- **FXL6408:** DEVICE_ID = 0xA2 (fabricante 101, correcto). Dirección 0xD1, salida 0xD1, alta impedancia 0x2E: IO0, 4, 6 y 7 son salidas en alto (CS sin seleccionar); IO1, 2, 3 y 5 en alta impedancia, con el pull-down por defecto (pull enable 0xFF, select 0x00). El registro de entrada da 0x00 aunque las salidas estén en alto: parece que solo refleja los pines de entrada.
- **LoRa SX1276 (CS IO6):** RegVersion = 0x00 (se espera 0x12) y RegOpMode = 0x00. Solo se leyó; no se escribió nada.
- **MAX6675 (CS IO7):** tres lecturas 0x0000.
- **Conclusión provisoria:** MISO (GPIO47) da siempre 0, así que nadie lo maneja. Puede ser que esos módulos no estén montados, o que necesiten algo que no conocemos: una habilitación de alimentación o un reset en IO1/IO2 del expansor, que hoy están con pull-down. No se manejan pines desconocidos sin el esquemático. La prueba de la microSD (con permiso) diría si MISO funciona.
- **Ethernet y HX711:** sin probar (no se conoce el CS del Ethernet; el HX711 no es SPI).
- **MISO (GPIO47) pegado a 0** (log 07): lee 0 con el pull-up interno (~45 kΩ) del ESP32 y con todos los CS en alto, y también con cada CS en bajo (LoRa, termocupla, HX711). Algo lo tira a tierra con más fuerza que el pull-up. El dueño confirma que el LoRa y la termocupla están soldados (sin antena LoRa). Hipótesis, por orden:
  1. El **DOUT del HX711** está conectado directo a MISO. Es push-pull, no tiene CS y se queda en bajo cuando hay un dato listo, así que bloquearía el bus para todos.
  2. Los periféricos SPI están **sin alimentación** (riel conmutado: ¿botón PWR o habilitación en FXL IO1/IO2?) y sujetan MISO a tierra con sus diodos de protección.
  3. MISO no está en GPIO47 en esta unidad.
  No se prueba nada más sin el esquemático: habría que manejar pines desconocidos.
- **microSD** (log 08; tarjeta puesta por el dueño con la placa sin energía, USB y batería desconectados): el montaje da `ESP_ERR_INVALID_RESPONSE`. Falló antes de escribir: no se creó `banco.txt` y no se formateó nada. Calza con MISO pegado a 0. Después de apagar la placa del todo, MISO sigue en 0, y el LoRa y la termocupla siguen sin responder.
- **Comparación con Nebula:** su montaje de la SD hace lo mismo que el bloque y el diagnóstico (CS por FXL IO0, IO4/6/7 en alto, pull-ups internos en MISO, MOSI y CLK, 4 MHz, SPI3), sin habilitación de alimentación. Pero Nebula dice que *su* IM-V2 arranca con **flash octal** («Octal Flash Mode Enabled», `opi_str`). Esta unidad tiene flash **quad** según el eFuse (esptool), y el firmware compilado para quad arranca. **Esta unidad no es igual a la placa en que se probó Nebula**: puede ser otra revisión u otro módulo (¿WROOM-1 N16R8?), y el pinout del SPI podría ser distinto.
- **LED RGB y relé** (logs 09 y 10, dos veces): el firmware hizo parpadear GPIO4, 5 y 6 (LED según el datasheet) y GPIO8 (relé, sin carga). El dueño **no vio el LED ni oyó el relé**. **BOOT (GPIO0):** en dos ventanas de 20 y 30 s, GPIO0 quedó siempre en 1. Falta confirmar si el dueño lo presionó en la segunda ventana.
- Junto con MISO en 0 y la flash quad, todo apunta a que **esta unidad no sigue el pinout del datasheet ni el de Nebula**, o a que la parte de periféricos está sin alimentación (¿botón PWR?). Lo que sí funciona: el I²C completo (5 chips) y el USB.

# B.3 — Firmware de captura (2026-12-14)
- `firmware/captura` + `herramientas/capturar.py`. Protocolo de líneas y comandos en la cabecera de `main.c`.
- Lazo único de 1 ms dueño del bus; BMI270 por FIFO (sin encabezado; orden de trama giro y después acelerómetro, comprobado con az ≈ +4054 LSB a ±8 g); BMM350 por sondeo de DRDY; BME688 forzado sin bloquear.
- Rendimiento medido (30 s, los tres juntos): con I²C a 100 kHz el BMM350 a 100 Hz pierde muestras (77 Hz); con **400 kHz** todo completo: BMI270 396,70 Hz (reloj del chip, nominal 400), BMM350 100,53 Hz, BME688 1 Hz, FIFO máx. 24 B, 0 desbordes, 0 errores I²C. Las capturas van a 400 kHz.
- Tiempo del BMI270: la placa fecha cada lote de la FIFO; `capturar.py` ajusta t = a + b·seq (residuo 0,52 ms de desviación estándar, 1,8 ms máximo).

# B.4 — Calibraciones (2026-12-14)
- `herramientas/calibrar.py` → `entregas/sensores/bme688/calibracion/chip-a.json` y `entregas/sensores/bmm350/calibracion/chip-a.json`.
- **BME688:** coeficientes con los nombres de `BME688_CALIBRATION` de sim-core (t1…g3, resHeatVal, resHeatRange), más los bytes crudos de la NVM. **Prueba con sim-core** (vendor/firmlab 42c3522, `node:24.14.0-slim`, `herramientas/probar_simcore_bme688.mjs`): con los ADC crudos de 60 mediciones reales, `bme688Temperature/Pressure/Humidity/Gas` dan **exactamente** lo que reportó la placa (0 diferencias en T, P, H y en las 58 mediciones de gas válidas).
- **BMM350:** solo las palabras de la OTP 0x0D–0x18 (las que usa la compensación; las otras pueden identificar al chip) y los coeficientes derivados. `herramientas/bmm350_compensar.py` rehace la compensación en Python desde esas palabras: en 6034 muestras, diferencia máxima con la placa de 0,0015 µT (redondeo de float32).
- **Para la Parte C:** el modelo `Bmm350` de sim-core solo tiene una OTP en cero; no puede usar `calibracion/chip-a.json`. Hace falta que lea las palabras de la OTP (o los coeficientes) y aplique la compensación de Bosch, igual que `bmm350_compensar.py`.
- **BMI270:** no aplica (no necesita calibración de fábrica para convertir; la escala es rango/32768).
- Corrección de paso: `capturar.py` escribía el CSV con `\r\n`; ahora usa `\n`.
- **LED fijo** (log 11): GPIO4, 5 y 6, cada uno 4 s en alto y 4 s en bajo. El dueño no vio nada. **Nebula no maneja ningún LED** (no hay referencias a LED, RGB, WS2812 ni led_strip en todo su repositorio), así que no aporta el pin. Pendiente: foto del LED, esquemático o qué hace el botón PWR.

## 2026-12-14: banco genérico, diagnóstico v2

- Con el diagnóstico v2, que al arrancar también leía el ID del BMA530 (0x18/0x19) y del FXL6408 (0x43/0x44),
  el FXL6408 quedó sin responder lecturas (err −1), aunque seguía apareciendo en el escaneo. Pasó dos veces seguidas.
  - El diagnóstico v1 recompilado leyó el FXL bien en la misma placa (ID 0xA2): no es el hardware.
  - Sin la lectura del BMA530 al arrancar, todo funciona.
  - Un `rd 0x18 0x00 1` o `rd 0x19 0x00 1` dado después del arranque no lo rompe.
  - Causa no aclarada: el BMA530 quedó fuera de la lista de IDs del arranque.
- La segunda lectura del DEVICE_ID del FXL6408 da 0xA0 en vez de 0xA2: es normal, porque el bit RST_INT se borra al leerlo.

## 2026-12-14 — El diseño de la placa (Fusion 360 y STEP del dueño)

El dueño entregó el diseño (`Imv2.f3z`, con el esquemático y la placa en XML de Eagle) y el STEP.
La netlist confirma lo que el banco midió: I²C en GPIO42/2; SPI en GPIO21 (MOSI), 38 (SCK) y
47 (MISO); y las direcciones 0x14, 0x18, 0x44, 0x68 y 0x76. Corrige o aclara lo siguiente:

- **No es un HX711, es un AD7794** (ADC de 24 bits por SPI): DOUT/RDY en MISO, CS en el pin 4 del FXL6408. Con su CS en alto, su DOUT debería quedar en alta impedancia. El perfil lo llama ahora `ad7794`.
  - El AD7794 se alimenta de PWR_IN (AVDD) y de 3V3 (DVDD).
  - MISO no tiene pull-up en la placa: solo R14/R15 en DAT1/DAT2 de la microSD.
  - La causa de MISO en 0 sigue abierta.
- **El relé lo maneja el pin 1 del FXL6408** (RELAY_CTL → R9 → BSS138 U7), no un GPIO. Por eso no sonó al mover GPIO8.
  - GPIO8 es la salida del micrófono (MIC_OUT).
  - GPIO9 es la salida del ADXL1005, no un ADXL1006.
- **LED RGB:** ánodo común a 3V3; los cátodos van por 1 kΩ a GPIO4 (R), GPIO5 (G) y GPIO6 (B), así que es **activo en bajo**. El log 11 los dejó 4 s en bajo y el dueño no vio nada. Habría que repetirlo mirando LED1, junto a la esquina del USB-C.
- **FXL6408:** 0 = SD_CS, 1 = RELAY_CTL, 2 = libre, 3 = IO_EX_3 (J19), 4 = CELL_CS (AD7794), 5 = RE/DE del RS-485, 6 = LORA_CS, 7 = TC_CS.
- **Otros pines:**
  - Ethernet KSZ8851SNL en GPIO7 (CS), 15 (SO), 16 (SCLK), 17 (SI), 18 (INT) y 46 (RST);
  - RS-485 en GPIO39 (DRV) y 41 (RCV);
  - VBAT_SENSE en GPIO3 (divisor de 1 MΩ / 1 MΩ);
  - J8 en GPIO48 y J19 en GPIO45, cada uno por 1 kΩ en serie con 1 kΩ a GND;
  - J16 en GPIO13/14;
  - J9 y J13 llevan UART0.
- **Módulo:** el diseño dice ESP32-S3-WROOM-2-N32R8V (32 MB de flash octal). Esta unidad tiene 16 MB de flash quad, así que el módulo montado no es el del diseño, o es otra revisión.

## 2026-12-17 — Sesión con la placa (H.4), con el dueño presente

- **LED RGB (LED1): no enciende con ningún firmware.** Tres pruebas, con el dueño mirando LED1:
  1. El componente `imv2_led` que entregó el dueño (LEDC a 1 kHz, activo en bajo, brillo 40/255), compilado sin cambios en `firmware/ejemplos/imv2-led/`. La consola marcó rojo, verde, azul, apagado y parpadeo amarillo a su hora, dos veces (una tras un reinicio).
  2. `fijo` del diagnóstico: GPIO4, 5 y 6 en **0** durante 4 s cada uno, y luego en **1** (por si fuera de cátodo común). Las 6 ventanas terminaron bien.
  3. El dueño confirma el mapa: rojo GPIO4, verde GPIO5, azul GPIO6.
  - El dueño no vio nada en ninguna. Como el firmware maneja los pines (cada comando respondió `fin=ok`), la falla es de hardware en esta unidad: el LED no está montado, está dañado, o su ánodo no recibe 3V3. Falta medir con multímetro la tensión en el ánodo de LED1.
  - Para FirmLab: el código que debería generar es el del componente del dueño (activo en bajo), que coincide con el kit (`board.json`, `onboard`, `active: low`).
- **VBAT_SENSE (GPIO3):** 2,119 V en el pin (64 muestras, dos series iguales; ADC1 con atenuación de 12 dB y calibración por curva). Con el divisor de 1 MΩ / 1 MΩ del diseño son **≈ 4,24 V**: una LiPo cargada, o la salida del cargador con el USB puesto. El diagnóstico tiene ahora `adc <gpio> <n>` (solo lectura; acepta pines de arranque y nunca los de flash, PSRAM o USB).
- **FXL6408, registros** (comando `fxlregs`):
  - 0x01 = 0xA2; dirección (0x03) = 0xD1; salida (0x05) = 0xD1; alta impedancia (0x07) = 0x2E; pull activo (0x0B) = 0xFF; pull-down (0x0D) = 0x00; entrada (0x0F) = 0x00.
  - Salidas 0, 4, 6 y 7 en alto, es decir, todos los CS en alto, también CELL_CS (pin 4).
  - El relé (pin 1) queda como entrada de alta impedancia con pull-down: apagado.
- **MISO (GPIO47):** con pull-up interno lee 0 sin ningún CS abajo y también bajando cada CS de a uno (sd, ad7794, lora, termo). Algo la sujeta a 0 con más fuerza que el pull-up (~45 kΩ) y no es un chip que responda solo al ser elegido. Sigue abierta; falta medir con multímetro la resistencia de MISO a GND con la placa sin alimentar.
- **Relé: funciona.** `exp rele 1 2` (salida 1 del FXL6408 en alto 2 s, sin carga): el dueño lo escuchó. Se activó 2 veces y no 3, porque el primer comando tras abrir el puerto llegó dañado (`comando_desconocido`; `diagnostico.py` debería mandar una línea vacía antes del primero). Después de la prueba el pin 1 queda como salida en 0 (dirección 0x03 = 0xD3, alta impedancia 0x07 = 0x2C): relé apagado.
- **El «cuelgue» del FXL6408 con el BMA530 no es hardware: es el límite de 8 dispositivos de firmlab-i2c.**
  - `firmlab_i2c` guarda un handle de ESP-IDF por dirección a la que se le habló (`FIRMLAB_I2C_MAX_DEVICES 8`) y **también lo guarda para las que no responden** (NACK).
  - El diagnóstico v2 leía, con el bus recién abierto, 10 direcciones: 0x76/77, 0x68/69, 0x14/15, 0x18/19 y 0x43/44, de las que cinco no existen. La décima, 0x44, ya no tenía lugar: `E firmlab_i2c: más de 8 dispositivos: sube FIRMLAB_I2C_MAX_DEVICES` y `SENSOR_ERR_BUS` en cada acceso, hasta reiniciar, que vacía la tabla.
  - Reproducido con `bmarepro 1` y `bmamask <m>`. Solo falla la máscara 63, la única que toca 10 direcciones: quitando cualquier grupo, o sin reabrir el bus (la tabla ya tenía 0x44 desde el arranque), funciona. `rdseq` con las mismas direcciones, sobre la tabla del arranque, tampoco falla.
  - El BMA530 solo aportaba dos direcciones más (0x18 y 0x19).
  - Nota sobre el registro I²C: la capa `registro_i2c` anota estos errores como `NACK` porque solo ve `SENSOR_ERR_BUS`; en estos casos no hubo transacción en el bus.
  - Para FirmLab: no guardar el handle de una dirección que no respondió (o liberarlo), y devolver un error distinto cuando la tabla está llena. Un estudiante que escanee el bus y lea IDs en dos direcciones posibles cae en esto con 5 sensores.
- **BMM350: un comando de PMU que llega con el PMU ocupado se pierde** (comando `bmmpmu c1 c2 espera_us`, 400 kHz, PMU_CMD_STATUS_0 bit 0).
  - BR (0x07) ocupa ≈ 11,97 ms; FGR (0x05), ≈ 16,4 ms.
  - Un FGR o NORMAL (0x01) enviado entre 0,2 y 10 ms después de un BR no cambia nada: el chip queda libre a los ≈ 12 ms y no hace el segundo. Un BR enviado durante un FGR, igual.
  - Enviado después de terminar (14 o 20 ms), el segundo comando corre: libre a 30,6 ms (BR + FGR) o a 28,8 ms (BR + NORMAL, que ocupa ≈ 14,5 ms).
  - Confirma el supuesto del modelo de FirmLab («a command written meanwhile is lost»).
  - Consecuencia en el lab SEN-04 con tick de 10 ms: `delay_ms(14)` dura 1 tick, es decir 0–10 ms. En la placa el FGR salió 8,1 ms después del BR y se perdió sin aviso. FirmLab espera siempre 10,29 ms (el tick entero), así que también lo pierde, pero por otro camino.
- **BMI270, tasa en la misma sesión:**
  - FIFO: 99,174 Hz (periodo 10 083 µs; 11 901 muestras en 120 s con `firmware/captura`, ajuste por recta).
  - Dato listo: 100,14 Hz (periodo 9 984–9 989 µs, 10 repeticiones de `tiempos`).
  - La diferencia (≈ 1 %) es estable y no es del método de medida: dos modos del mismo chip, el mismo día y sin desconectar la placa.
- **BMI270, carga de la configuración (8 KiB en 128 escrituras de 64 bytes a 0x5E, 400 kHz):**
  - Placa: 228,9 ms con `tiempos` y 232,7 ms en el lab SEN-03 con el registro puesto (costo ≈ 5 µs por transacción).
  - FirmLab, modo real: 201,3 ms.
  - Cada escritura dura 1,60 ms en la placa, y entre escrituras pasan 202 µs (mediana; máx. 257 µs) de software del driver de ESP-IDF, que FirmLab no modela.
