# STM32duino: los labs del Uno en la NUCLEO‑G474RE (Etapa 22)

Los temas de los labs UNO‑0x con **Arduino_Core_STM32 (STM32duino)** en la **NUCLEO‑G474RE**. La HAL
de ST sigue en [`../nucleo-g474re`](../nucleo-g474re) (labs ST‑2x): esto no la reemplaza, la
complementa. La matriz completa está en [`docs/paridad-frameworks.md`](../../../docs/paridad-frameworks.md).

| Lab | Tema | Par en el Uno | Par en HAL | Renode |
|---|---|---|---|---|
| STA‑01 | Blink en LD2 (PA5) | UNO‑01 | — (LD2 en ST‑21 guiado) | ✅ corre: LED y serie |
| STA‑02 | ADC (A0 = PA0) + PWM 1 kHz en PA6 (TIM3_CH1) | UNO‑03, UNO‑05 | ST‑22, ST‑21 | ✅ corre: ADC, PWM y serie |
| STA‑03 | Serie: eco y comandos por el VCP del ST‑LINK | UNO‑02 | ST‑26 | ✅ corre: serie en los dos sentidos |
| STA‑04 | I²C: el BME688 con el driver del bloque `bme688` | — | ST‑25 | ✅ corre: el BME688 de sim-core por I2C1 (Etapa 27B) |
| STA‑05 | SPI: los ocho canales de un MCP3008 (CS en D7, PA8) | — | — (ESP‑23 en la ESP32) | ✅ corre: el MCP3008 de sim-core por SPI1, con deslizadores (Etapa 27B) |
| STA‑07 | CAN: FDCAN1 manda y FDCAN2 filtra, por la HAL de ST | — | ST‑20 | ✅ corre: los dos en un bus de Renode, sin tiempos de bit ni arbitraje (C3.11) |

## Toolchain e imagen

- **PlatformIO 6.2.0** en `firmlab/build-worker:dev`, plataforma **`ststm32@19.6.0`** (la misma de
  la HAL) con `framework = arduino`: paquete **`framework-arduinoststm32` 4.21200.0 = core
  2.12.0**. Lo baja `make bootstrap` (`tools/toolchains.sh`); después compila sin red.
- **Soporte de la placa** (documentación oficial del core, `docs/supported-boards`): «Nucleo
  G474RE | STM32G474RE | `NUCLEO_G474RE` | 1.7.0». Variante `variant_NUCLEO_G474RE.h`:
  `LED_BUILTIN` = PA5; consola en PA2/PA3.
- Compilar: `make variants` o `tools/variants/build.sh nucleo-g474re-arduino STA-02`.

## Nivel lógico, pines y limitaciones

- **3,3 V.** Muchos pines digitales toleran 5 V como entrada (FT), pero **las entradas analógicas
  no**. El potenciómetro va entre 3V3 y GND.
- **ADC de 12 bits a 3,3 V** (VDDA). El Uno tiene 10 bits a 5 V.
- **PWM:** `analogWrite()` elige el timer según el pin. STA‑02 usa `HardwareTimer` para fijar TIM3
  canal 1 en PA6, como CubeMX y ST‑21.
- **Consola:** el core la pone en LPUART1 (AF12) en PA2/PA3. `platformio.ini` la mueve a USART2
  (AF7) en los mismos pines, como la plantilla HAL. En la placa, los dos llegan al VCP del ST‑LINK
  (UM2505); en Renode solo existe USART2.
- **I²C1** en D14 (PB9, SDA) y D15 (PB8, SCL), como ST‑25. Wire guarda 32 bytes por transacción.
- **SPI1** en D13 (PA5, SCK, el mismo pin que LD2), D12 (PA6, MISO) y D11 (PA7, MOSI). Cada pieza
  lleva su CS en un GPIO: en el emulador, la pantalla ST7789 en D10 (PB6) con D/C en D9 (PC7), el
  RC522 en D8 (PA9) y el MCP3008 en D7 (PA8).
- **Renode:** STA‑01, STA‑02 y STA‑03 corren en la plataforma de la NUCLEO. Para eso, el modelo de
  RCC responde HSI48RDY: el reloj del core enciende el HSI48. Desde la Etapa 27B corre también
  STA‑04. Le faltaba el DWT, con el que STM32duino cuenta sus microsegundos, y su I2C1 es ahora
  `FirmLabI2C.cs`, con el BME688 de sim-core en el servidor de dispositivos (ver
  `docs/emulacion.md`).
- **No hay otras placas STM32** (BluePill, Nucleo‑F4): ver la matriz.

- **CAN:** FDCAN1 en PA12 (TX) y PA11 (RX), FDCAN2 en PB13 (TX) y PB12 (RX). En la mesa, cada uno necesita
  su transceptor de 3,3 V y el par, 120 Ω en los dos extremos. STA‑07 no se ha corrido en una placa.

## Seguridad

- No hay credenciales ni red.
- Cargar en la placa: por el ST‑LINK de la NUCLEO (ver `docs/paridad-frameworks.md`). Nunca
  conectes 5 V a una entrada analógica.

Código propio del curso, MIT. El driver del BME688 es el del bloque `bme688`, con su crédito.
