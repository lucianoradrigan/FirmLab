# Ejemplos por pieza (Etapa 23)

Un ejemplo corto por pieza del catálogo (`packs/components/<id>`) y por framework, el que muestra
la ficha de la pieza (`#/parts/<id>`, pestaña «Código») y el que corre en «Pruébalo».

```
packs/firmware/parts/<pieza>/<framework>/main.cpp   (o main.py en rpi-python)
```

| Framework | Placa | Toolchain | Dónde corre |
|---|---|---|---|
| `arduino-avr` | Arduino Uno R3 | `packs/firmware/arduino-uno-r3/platformio.ini` (`atmelavr@5.1.0`) | avr8js en el navegador, con el modelo de la pieza |
| `esp32-arduino` | ESP32-S3-DevKitC-1 | `packs/firmware/esp32-arduino/platformio.ini` (`-e devkitc1`) | compila; QEMU para lo que es GPIO y LEDC |
| `stm32-arduino` | NUCLEO-G474RE | `packs/firmware/nucleo-g474re-arduino/platformio.ini` | compila; Renode para GPIO y PWM |
| `rpi-python` | Raspberry Pi | gpiozero | la Pi del navegador cuando gpiozero lo simula |

`make parts` los compila todos en Docker, sin red (`tools/parts/build.sh`). `make parts-fixtures`
copia el `.hex` de cada ejemplo del Uno a `packages/sim-core/fixtures/parts/`: la ficha lo carga sin
pasar por el runner, y las pruebas de sim-core lo corren contra el modelo de la pieza.

## Pines del Uno (los mismos en los labs‑proyecto)

| Pieza | Pines |
|---|---|
| Servo | SIGNAL D9 (PB1, OC1A del Timer1) |
| HC‑SR04 | TRIG D12 (PB4), ECHO D11 (PB3) |
| Tira WS2812B | DIN D6 (PD6) |
| Zumbador (activo o pasivo) | D8 (PB0) |
| Relé | IN D7 (PD7) |
| Motor DC (TB6612FNG) | AIN1 D4, AIN2 D3, PWMA D5, STBY D2 |
| LDR | A0 (PC0); la segunda, A1 (PC1) |
| Teclado 4×4 | filas D2–D5 (PD2–PD5), columnas A0–A3 (PC0–PC3) |
| Paso a paso 28BYJ-48 (ULN2003) | IN1 D8, IN2 D9, IN3 D10, IN4 D11 |
| LED RGB | R D9, G D10, B D11 |
| Servo de rotación continua | SIGNAL D9 (PB1) |

Las piezas de la línea P (AS5600, PCA9685, BMA530, LCD I²C, motor con encoder, NEMA 17, ESC, MOSFET, servo de
bus, SSD1306, DHT22 y TMP102) tienen sus pines, en las cuatro placas, en [`pins.json`](pins.json): lo leen la
ficha y sus pruebas. La OLED y la LCD corren también en QEMU (ESP32-S3) con estos mismos ejemplos.
