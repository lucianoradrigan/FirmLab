# Arduino‑ESP32: los labs del Uno en la ESP32‑S3 (Etapa 22)

Los temas de los labs UNO‑0x, escritos con el **core Arduino‑ESP32** para la **ESP32‑S3‑DevKitC‑1**
y la **IM‑V2**. Son variantes de framework: el mismo tema, otro framework u otra placa. La matriz
completa está en [`docs/paridad-frameworks.md`](../../../docs/paridad-frameworks.md).

| Lab | Tema | Par en el Uno | Par en ESP‑IDF |
|---|---|---|---|
| ESPA‑01 | Blink con el LED de la placa | UNO‑01 | ESP‑21 (GPIO con interrupción) |
| ESPA‑02 | ADC + PWM: una entrada analógica fija el brillo | UNO‑03, UNO‑05 | ESP‑22 (ADC calibrado) |
| ESPA‑03 | Serie: eco y comandos `on`, `off`, `status` | UNO‑02 | ESP‑25 (UART con tramas) |
| ESPA‑04 | I²C: el BME688 con el driver del bloque `bme688` | — | SEN‑02 |
| ESPA‑05 | Wi‑Fi + MQTT contra el Mosquitto local | — | IOT‑01, IOT‑02 |

## Toolchain e imagen

- **PlatformIO 6.2.0** en `firmlab/build-worker:dev` (la misma imagen de los demás labs), con
  **pioarduino 55.03.312‑1 = Arduino‑ESP32 3.3.12**: la plataforma de `upstream/esp-labs`, ya
  en `.cache/platformio` tras `make bootstrap`. No se agregó una imagen nueva.
- Entornos: `devkitc1` (`esp32-s3-devkitc1-n16r8`) e `im_v2` (`esp32-s3-devkitc-1-n32r8v` con
  16 MB de flash, como la placa). Los pines de cada placa están en `include/board_pins.h`.
- Compilar: `make variants` (todas) o `tools/variants/build.sh esp32-arduino ESPA-04 im_v2`. La
  web compila con el runner (familia `framework-labs`).
- ESPA‑04 no copia el driver: `labs/ESPA-04/lab.json` dice qué archivos de `packs/blocks/` van
  junto al sketch.

## Nivel lógico, pines y limitaciones

- **3,3 V.** Ningún pin de la ESP32‑S3 tolera 5 V: un módulo de 5 V necesita un divisor o un
  conversor de nivel (en I²C, pull‑ups a 3,3 V).
- **ADC de 12 bits**, no lineal en los extremos; `analogReadMilliVolts()` usa la calibración del
  chip. Solo pines del **ADC1**: el ADC2 lo ocupa el Wi‑Fi.
- **PWM** por el periférico LEDC (`ledcAttach`, `ledcWrite`); `analogWrite` también lo usa.
- **DevKitC‑1:** el LED de la placa es un WS2812 en GPIO48 (38 en la revisión v1.1); el PWM va a
  un LED externo en GPIO4 y el potenciómetro a GPIO1.
- **IM‑V2:** LED1 es RGB discreto, **activo en bajo** (GPIO4/5/6). El ADC lee la batería por su
  divisor en GPIO3, que también es un pin de arranque. El I²C de los sensores es SDA GPIO42 y
  SCL GPIO2. La consola es el USB nativo.
- **Pines de arranque de la ESP32‑S3:** 0, 3, 45 y 46. No los uses como salidas con carga.
- **Simulación:** compilan en FirmLab. La DevKitC corre en QEMU como los labs de esp‑labs; la
  IM‑V2 no tiene emulador.

## Seguridad

- ESPA‑05 trae `TU_RED`, `TU_CLAVE` e `IP_DEL_BROKER` como **marcadores**. Pon los tuyos solo en
  tu copia y no los subas.
- MQTT sin TLS ni usuario: sirve en la red del laboratorio, no en Internet.

Código propio del curso, MIT. El driver del BME688 es el del bloque `bme688`, con su crédito.
