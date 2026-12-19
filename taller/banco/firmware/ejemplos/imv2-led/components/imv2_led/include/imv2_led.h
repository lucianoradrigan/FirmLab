/* LED RGB de la placa IM-V2 (ESP32-S3). Componente ESP-IDF. Ver README.md. */
#pragma once
#include <stdint.h>
#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

/* Configura LEDC y deja el LED apagado. Llamar una vez antes de todo lo demás. */
esp_err_t imv2_led_init(void);

/* Color fijo, 0..255 por canal (escalado por el brillo). Detiene el parpadeo. */
esp_err_t imv2_led_set(uint8_t r, uint8_t g, uint8_t b);

/* Apaga el LED y detiene el parpadeo. */
esp_err_t imv2_led_off(void);

/* Parpadeo en segundo plano: no bloquea. on_ms y off_ms deben ser > 0. */
esp_err_t imv2_led_blink(uint8_t r, uint8_t g, uint8_t b,
                         uint32_t on_ms, uint32_t off_ms);

/* Brillo máximo, 0..255 (por defecto IMV2_LED_BRIGHTNESS).
 * Se aplica de inmediato al color actual. */
esp_err_t imv2_led_set_brightness(uint8_t brightness);

#ifdef __cplusplus
}
#endif
