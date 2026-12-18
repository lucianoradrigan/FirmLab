// Los pines de cada placa, en un solo lugar: el lab no fija ninguno. platformio.ini define
// FIRMLAB_BOARD_DEVKITC1 o FIRMLAB_BOARD_IMV2 según el entorno (-e devkitc1 / -e im_v2).
// Todo es de 3,3 V: un módulo de 5 V necesita un divisor o un conversor de nivel.
#pragma once

#if defined(FIRMLAB_BOARD_IMV2)
// IM-V2 (packs/boards/im-v2): LED1 es un RGB discreto, activo en bajo (R GPIO4, G GPIO5, B GPIO6).
#define BOARD_NAME        "IM-V2"
#define BOARD_LED_R       4
#define BOARD_LED_G       5
#define BOARD_LED_B       6
#define BOARD_LED_ON      LOW
#define BOARD_LED_OFF     HIGH
// Sin potenciómetro en la placa: el ADC lee la batería por su divisor (GPIO3, ADC1_CH2).
// GPIO3 es un pin de arranque (fuente de JTAG): leerlo como entrada analógica no lo cambia.
#define BOARD_ADC_PIN     3
#define BOARD_ADC_WHAT    "bateria (divisor)"
#define BOARD_PWM_PIN     BOARD_LED_G
#define BOARD_PWM_INVERT  1
// El bus de los sensores (J15_I2C): SDA GPIO42, SCL GPIO2, pull-ups de 5,2 kΩ en la placa.
#define BOARD_I2C_SDA     42
#define BOARD_I2C_SCL     2
#define BOARD_BME688_ADDR 0x76

#elif defined(FIRMLAB_BOARD_DEVKITC1)
// ESP32-S3-DevKitC-1: un LED RGB direccionable (WS2812) en GPIO48 (38 en la revisión v1.1).
#define BOARD_NAME        "ESP32-S3-DevKitC-1"
#define BOARD_RGB_PIN     48
// Potenciómetro en GPIO1 (ADC1_CH0: el ADC2 lo ocupa el Wi-Fi) y un LED externo con su
// resistencia en GPIO4 para el PWM.
#define BOARD_ADC_PIN     1
#define BOARD_ADC_WHAT    "potenciometro"
#define BOARD_PWM_PIN     4
#define BOARD_PWM_INVERT  0
// I²C como en los ejemplos de los bloques (packs/blocks/*/example/board_pins.h).
#define BOARD_I2C_SDA     8
#define BOARD_I2C_SCL     9
#define BOARD_BME688_ADDR 0x76

#else
#error "Define FIRMLAB_BOARD_DEVKITC1 o FIRMLAB_BOARD_IMV2 (platformio.ini lo hace por entorno)"
#endif
