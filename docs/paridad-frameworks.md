# Un lab, varios frameworks: matriz de paridad (Etapa 22)

Un mismo tema, escrito en cada framework que FirmLab enseña: el Uno con el core Arduino AVR, la
ESP32‑S3 con Arduino‑ESP32 o con ESP‑IDF, la NUCLEO‑G474RE con STM32duino o con la HAL de ST, y la
Raspberry Pi con Python. La progresión de los temas está inspirada en patrones de cursos públicos;
el código es propio del curso.

La fuente de verdad es [`packs/firmware/variants.json`](../packs/firmware/variants.json)
(esquema en `packages/pack-schema/src/variants.ts`). Esta tabla se escribe a partir de ese
archivo, y una prueba comprueba que los dos digan lo mismo. En una lección cuyo tema tiene otra
variante en la placa elegida, aparece un **selector de framework** junto a la lección.

**Estados:** ✅ existe y compila · 🟡 existe sin verificar · ➕ se agrega en esta etapa (y compila) ·
⚠️ requiere adaptación · ❌ no aplica.

| Tema | `arduino-avr` (Uno) | `esp32-arduino` | `esp32-idf` | `stm32-arduino` (STM32duino) | `stm32-hal` | `rpi-python` |
|---|---|---|---|---|---|---|
| GPIO: blink | ✅ UNO-01 | ✅ ➕ 01, ESPA-01 | ✅ ESP-21 | ➕ STA-01 | ✅ ST-21 | ✅ RPI-21 |
| ADC y PWM | ✅ UNO-03, UNO-05 | ➕ ESPA-02 | ✅ ESP-22 | ➕ STA-02 | ✅ ST-22, ST-21 | ✅ RPI-22 |
| UART y monitor serie | ✅ UNO-02 | ➕ ESPA-03 | ✅ ESP-25 | ➕ STA-03 | ✅ ST-26 | ⚠️ |
| I²C con un sensor del catálogo | ✅ Proyectos (generador) | ➕ ESPA-04 | ✅ SEN-02 | ➕ STA-04 | ✅ ST-25 | ✅ RPI-23 |
| SPI | ⚠️ | ✅ 03 | ✅ ESP-23 | ➕ STA-05 | ⚠️ | ✅ RPI-22 |
| Wi-Fi y MQTT | ❌ | ✅ ➕ W1, ESPA-05 | ✅ IOT-02 | ❌ | ❌ | ✅ IOT-08 |
| Bluetooth LE | ❌ | ✅ B1 | ✅ IOT-05 | ❌ | ❌ | ✅ IOT-05 |
| Deep sleep | ⚠️ | ⚠️ | ✅ IOT-07 | ⚠️ | ⚠️ | ❌ |
| ESP-NOW sin router | ❌ | ➕ ESPA-06 (DevKitC‑1, IM‑V2) | ➕ IOT-09 (bloque firmlab-espnow) | ❌ | ❌ | ❌ |
| Proyecto: barrera de estacionamiento | ➕ OBJ-01 | ➕ OBJ-01 | ⚠️ Proyectos (generador) | ➕ OBJ-01 | ⚠️ Proyectos (generador) | ⚠️ ejemplos por pieza |
| Proyecto: radar de barrido | ➕ OBJ-02 | ➕ OBJ-02 | ⚠️ Proyectos (generador) | ➕ OBJ-02 | ⚠️ Proyectos (generador) | ⚠️ ejemplos por pieza |
| Proyecto: lámpara de ambiente | ➕ OBJ-03 | ➕ OBJ-03 | ⚠️ Proyectos (generador) | ➕ OBJ-03 | ⚠️ Proyectos (generador) | ❌ |
| Proyecto: cerradura con clave | ➕ OBJ-04 | ➕ OBJ-04 | ⚠️ Proyectos (generador) | ➕ OBJ-04 | ⚠️ Proyectos (generador) | ⚠️ ejemplos por pieza |
| Proyecto: seguidor de luz | ➕ OBJ-05 | ➕ OBJ-05 | ⚠️ Proyectos (generador) | ➕ OBJ-05 | ⚠️ Proyectos (generador) | ⚠️ ejemplos por pieza |
| Proyecto: alarma de puerta | ➕ OBJ-06 | ➕ OBJ-06 (DevKitC‑1, IM‑V2) | ⚠️ Proyectos (generador) | ➕ OBJ-06 | ⚠️ Proyectos (generador) | ⚠️ ejemplos por pieza |
| Proyecto: motor con inercia | ➕ OBJ-07 | ➕ OBJ-07 (QEMU) | ⚠️ Proyectos (generador) | ⚠️ Proyectos (generador) | ⚠️ Proyectos (generador) | ⚠️ ejemplos por pieza |
| UART: no perder bytes | ⚠️ | ⚠️ | ⚠️ | ➕ STA-06 (Renode) | ⚠️ | ⚠️ |
| CAN: dos controladores y un filtro | ❌ | ⚠️ | ⚠️ | ➕ STA-07 (Renode) | ⚠️ | ❌ |

OBJ‑07 y STA‑06 son de la línea T (T6): el primero comparte su `main.cpp` entre el Uno y la DevKitC‑1.

Las filas de ESP‑NOW y de los labs‑proyecto OBJ‑01…06 son de la Etapa 23: su ➕ es de esa etapa. Un
mismo `main.cpp` por lab compila en el Uno, la DevKitC‑1, la IM‑V2 y la NUCLEO (`make variants`); en
ESP‑IDF y en la HAL, el generador de Proyectos escribe las mismas piezas.

Las celdas con dos marcas tienen un lab que ya existía y uno nuevo. Por ejemplo, en Arduino‑ESP32
GPIO está la lección 01 de esp‑labs y ESPA‑01. Los ids son labs del runner o lecciones de FirmLab.

## Qué hay en cada framework

| Framework | Placa(s) | Toolchain (imagen de Docker) | Dónde está | Sin la placa |
|---|---|---|---|---|
| `arduino-avr` | Arduino Uno R3 | PlatformIO `atmelavr@5.1.0` en `firmlab/build-worker:dev` | `packs/firmware/arduino-uno-r3` | avr8js en el navegador |
| `esp32-arduino` | DevKitC‑1, IM‑V2 | pioarduino 55.03.312 (Arduino‑ESP32 3.3.12) en `firmlab/build-worker:dev` | `upstream/esp-labs` (33 labs) y `packs/firmware/esp32-arduino` (ESPA‑01…05) | QEMU (DevKitC); la IM‑V2 no tiene emulador |
| `esp32-idf` | DevKitC‑1 | `espressif/idf:v5.5.5`; los SEN, `firmlab/wasm-worker:dev` | bloques (`packs/blocks`), handbook ESP‑2x | WebAssembly (SEN), simulación de red (IOT) |
| `stm32-arduino` | NUCLEO‑G474RE | PlatformIO `ststm32@19.6.0` + `framework-arduinoststm32` 4.21200.0 (core 2.12.0) | `packs/firmware/nucleo-g474re-arduino` (STA‑01…05) | Renode (STA‑01…05; STA‑04 y STA‑05 desde la Etapa 27B) |
| `stm32-hal` | NUCLEO‑G474RE | PlatformIO `ststm32@19.6.0`, `framework = stm32cube` | `packs/firmware/nucleo-g474re` + handbook ST‑2x | Renode |
| `rpi-python` | Pi 5, Pi Zero 2 W | Python 3 (Pyodide en el navegador) | handbook RPI‑2x, bloques Python | Pyodide |

Los labs ESP‑2x del handbook (pista «ESP‑IDF en C») se compilan con `make handbook-idf`
(ESP‑IDF 5.5.5, en Docker y sin red). Compilan los seis, ESP‑21 a ESP‑26. En ESP‑25 la
fuente del handbook llama a `uart_set_pin()` con 7 argumentos y la función recibe 5: la guía muestra y
compila la versión corregida, en `packs/firmware/handbook-fixes`.

## Notas que importan al cambiar de placa

### 3,3 V frente a 5 V
- El **Uno trabaja a 5 V**. La ESP32‑S3, la STM32G474 y la Raspberry Pi trabajan a **3,3 V**.
- Un sensor o módulo de 5 V conectado a una ESP32 o a una STM32 necesita un **divisor** (en una
  entrada lenta) o un **conversor de nivel** (en I²C, SPI o UART).
- **ESP32‑S3:** ningún pin tolera 5 V.
- **STM32G474:** muchos pines digitales toleran 5 V como entrada (FT), pero **ninguna entrada
  analógica** lo hace.
- **Pi:** sus GPIO no toleran 5 V.
- **I²C:** las resistencias de pull‑up van a la tensión del microcontrolador. Un módulo «de 5 V»
  con pull‑ups a 5 V no se conecta directo a una placa de 3,3 V.

### ADC
- **Uno:** 10 bits (0…1023), referencia de 5 V.
- **ESP32‑S3:**
  - 12 bits (0…4095), con atenuación hasta unos 3,1 V;
  - **no es lineal** en los extremos: `analogReadMilliVolts()` usa la calibración del chip;
  - **el ADC2 compite con el Wi‑Fi**: usa pines del ADC1.
- **STM32G474:** 12 bits a 3,3 V (VDDA), con calibración propia (ST‑22).
- **Raspberry Pi:** no tiene ADC. Necesita un conversor externo, como el MCP3008 por SPI (RPI‑22).

### Timers y PWM
- **`analogWrite()` no hace lo mismo en cada core.**
  - **Uno:** cada pin PWM es de un timer fijo, a 490 o 980 Hz, con 8 bits.
  - **Arduino‑ESP32:** es el periférico **LEDC**; `ledcAttach(pin, frecuencia, bits)` elige ambas
    cosas.
  - **STM32duino:** el **timer depende del pin**, según el mapa de la variante. `HardwareTimer`
    fija timer y canal, como CubeMX; STA‑02 usa TIM3_CH1 en PA6, igual que ST‑21.
- **ESP‑IDF:** el driver LEDC.
- **HAL:** `TIM3` configurado a mano (ST‑21: preescaler 169, periodo 999 → 1 kHz).

### Los pines de cada placa
- **Uno:** LED L en D13 (PB5). I²C en A4/A5. Serie por el ATmega16U2.
- **ESP32‑S3‑DevKitC‑1:**
  - el LED de la placa es un **RGB direccionable WS2812 en GPIO48** (GPIO38 en la v1.1): no se
    prende con `digitalWrite`, sino con `rgbLedWrite()`;
  - pines de arranque: 0, 3, 45 y 46;
  - en las variantes, I²C en GPIO8/9, potenciómetro en GPIO1 y LED externo para el PWM en GPIO4.
- **IM‑V2:**
  - LED1 RGB discreto, **activo en bajo**, en GPIO4/5/6;
  - batería por un divisor en GPIO3, que también es pin de arranque;
  - I²C de los sensores en SDA GPIO42 y SCL GPIO2, con el BME688 en **0x76**;
  - consola por el USB nativo.
- **NUCLEO‑G474RE:**
  - **LD2 en PA5** (D13); B1 en PC13;
  - el **VCP del ST‑LINK está en PA2/PA3**, donde llegan tanto USART2 como LPUART1 (UM2505).
    STM32duino usa LPUART1 por defecto; las variantes lo pasan a USART2, como la HAL y como Renode;
  - I²C1 en D14/D15 (PB9/PB8).
- **Raspberry Pi:** GPIO por número BCM. I²C1 en GPIO2/3. SPI0 en GPIO8–11.

### Bibliotecas que no existen en todos los cores
- **Wi‑Fi y BLE:** solo la ESP32 tiene radio; en el Uno y la NUCLEO son ❌.
- **ESP32 en Arduino:** el Wi‑Fi es `WiFi.h` y BLE es NimBLE‑Arduino (esp‑labs).
- **MQTT:** ESPA‑05 escribe MQTT 3.1.1 a mano sobre `WiFiClient`, sin librerías.
- **Deep sleep:** en Arduino‑ESP32 se usan las funciones `esp_sleep_*` de ESP‑IDF. En STM32duino
  hace falta la librería STM32LowPower. En el Uno, `avr/sleep.h`. Ninguno de esos labs existe
  todavía (⚠️).

## Otras placas STM32 (⚠️, no se agregan)

| Placa | Qué haría falta |
|---|---|
| «Blue Pill» (STM32F103C8) | Una plataforma de Renode para el F1, la variante `BLUEPILL_F103C8` del core, un ST‑LINK o adaptador USB‑serie externo, y revisar el cristal y el LED (PC13, activo en bajo). |
| Nucleo‑F401RE / F411RE | Un pack de placa, su plataforma de Renode (la familia F4 existe en Renode) y otro `board` en `platformio.ini`. Los labs STA son casi los mismos: LD2 sigue en PA5 y el VCP en USART2. |

## Compilar y probar

- **Todas las variantes, en Docker y sin red:** `make variants`. También una sola:
  `tools/variants/build.sh esp32-arduino ESPA-04 im_v2`.
- **En la web:** abre una lección con selector (por ejemplo ST‑26 con la NUCLEO) y elige el otro
  framework. El panel compila con el runner y, si la placa tiene emulador, la corre.

### En la placa (hardware)

**Arduino‑ESP32** (DevKitC‑1 o IM‑V2), con `esptool` sobre el puerto serie de la placa. Lo
siguiente graba la imagen completa sin borrar la flash:

```sh
tools/variants/build.sh esp32-arduino ESPA-01 devkitc1      # o im_v2
esptool --chip esp32s3 --port /dev/ttyACM0 --baud 460800 write-flash 0x0 \
  .cache/variants/esp32-arduino/ESPA-01-devkitc1/.pio/build/devkitc1/firmware.factory.bin
```

- En la IM‑V2, el puerto es el USB nativo.
- Si no entra en modo de descarga, mantén BOOT al conectar.
- Monitor: 115200 baudios.

**STM32duino** (NUCLEO‑G474RE), por el ST‑LINK de la placa, con STM32CubeProgrammer:

```sh
tools/variants/build.sh nucleo-g474re-arduino STA-02
STM32_Programmer_CLI -c port=SWD -w \
  .cache/variants/nucleo-g474re-arduino/STA-02-nucleo_g474re/.pio/build/nucleo_g474re/firmware.elf -v -rst
```

- La NUCLEO también aparece como unidad USB: copiar el `.bin` ahí la graba.
- Monitor: el puerto serie del ST‑LINK, a 115200 baudios.
