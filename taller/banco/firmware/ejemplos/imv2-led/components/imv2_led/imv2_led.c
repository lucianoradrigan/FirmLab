#include "imv2_led.h"

#include <stdbool.h>
#include "driver/ledc.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"

/* Ajustes. Se pueden redefinir desde el CMakeLists del proyecto. */
#ifndef IMV2_LED_R_GPIO
#define IMV2_LED_R_GPIO       4
#endif
#ifndef IMV2_LED_G_GPIO
#define IMV2_LED_G_GPIO       5
#endif
#ifndef IMV2_LED_B_GPIO
#define IMV2_LED_B_GPIO       6
#endif
#ifndef IMV2_LED_ACTIVE_HIGH
#define IMV2_LED_ACTIVE_HIGH  0   /* 0 = ánodo común: nivel bajo enciende */
#endif
#ifndef IMV2_LED_BRIGHTNESS
#define IMV2_LED_BRIGHTNESS   40  /* 0..255; a tope encandila */
#endif
#ifndef IMV2_LED_TIMER
#define IMV2_LED_TIMER        LEDC_TIMER_0
#endif
#ifndef IMV2_LED_FIRST_CHANNEL
#define IMV2_LED_FIRST_CHANNEL 0  /* usa este canal y los dos siguientes */
#endif

#define MODE LEDC_LOW_SPEED_MODE

static SemaphoreHandle_t s_lock;
static esp_timer_handle_t s_timer;
static uint8_t s_color[3];
static uint8_t s_brightness = IMV2_LED_BRIGHTNESS;
static uint32_t s_on_ms, s_off_ms;
static bool s_blinking, s_lit;
static int64_t s_next_us;   /* descarta callbacks de un parpadeo ya reemplazado */

static uint32_t to_duty(uint8_t value) {
    uint32_t duty = (uint32_t)value * s_brightness / 255;
    /* En 8 bits el 100 % es 256, no 255: con 255 un LED de ánodo común
     * queda brillando tenue cuando debería estar apagado. */
    return IMV2_LED_ACTIVE_HIGH ? duty : 256 - duty;
}

static esp_err_t apply(bool lit) {
    for (int i = 0; i < 3; i++) {
        ledc_channel_t ch = (ledc_channel_t)(IMV2_LED_FIRST_CHANNEL + i);
        esp_err_t err = ledc_set_duty(MODE, ch, to_duty(lit ? s_color[i] : 0));
        if (err == ESP_OK) err = ledc_update_duty(MODE, ch);
        if (err != ESP_OK) return err;
    }
    s_lit = lit;
    return ESP_OK;
}

static esp_err_t schedule(uint32_t ms) {
    s_next_us = esp_timer_get_time() + (int64_t)ms * 1000;
    return esp_timer_start_once(s_timer, (uint64_t)ms * 1000);
}

static void on_timer(void *arg) {
    xSemaphoreTake(s_lock, portMAX_DELAY);
    if (s_blinking && esp_timer_get_time() >= s_next_us) {
        bool lit = !s_lit;
        apply(lit);
        schedule(lit ? s_on_ms : s_off_ms);
    }
    xSemaphoreGive(s_lock);
}

esp_err_t imv2_led_init(void) {
    if (s_lock) return ESP_OK;

    ledc_timer_config_t timer = {
        .speed_mode = MODE, .timer_num = IMV2_LED_TIMER,
        .duty_resolution = LEDC_TIMER_8_BIT, .freq_hz = 1000,
        .clk_cfg = LEDC_AUTO_CLK,
    };
    esp_err_t err = ledc_timer_config(&timer);
    if (err != ESP_OK) return err;

    const int pins[3] = { IMV2_LED_R_GPIO, IMV2_LED_G_GPIO, IMV2_LED_B_GPIO };
    for (int i = 0; i < 3; i++) {
        ledc_channel_config_t channel = {
            .gpio_num = pins[i], .speed_mode = MODE,
            .channel = (ledc_channel_t)(IMV2_LED_FIRST_CHANNEL + i),
            .timer_sel = IMV2_LED_TIMER, .duty = to_duty(0),
        };
        err = ledc_channel_config(&channel);
        if (err != ESP_OK) return err;
    }

    const esp_timer_create_args_t args = { .callback = on_timer, .name = "imv2_led" };
    err = esp_timer_create(&args, &s_timer);
    if (err != ESP_OK) return err;

    s_lock = xSemaphoreCreateMutex();
    return s_lock ? ESP_OK : ESP_ERR_NO_MEM;
}

static esp_err_t start(uint8_t r, uint8_t g, uint8_t b,
                       uint32_t on_ms, uint32_t off_ms) {
    if (!s_lock) return ESP_ERR_INVALID_STATE;
    xSemaphoreTake(s_lock, portMAX_DELAY);
    esp_timer_stop(s_timer);   /* da error si no corría; no importa */
    s_color[0] = r; s_color[1] = g; s_color[2] = b;
    s_on_ms = on_ms; s_off_ms = off_ms;
    s_blinking = on_ms > 0;
    esp_err_t err = apply(true);
    if (err == ESP_OK && s_blinking) err = schedule(on_ms);
    xSemaphoreGive(s_lock);
    return err;
}

esp_err_t imv2_led_set(uint8_t r, uint8_t g, uint8_t b) {
    return start(r, g, b, 0, 0);
}

esp_err_t imv2_led_off(void) {
    return start(0, 0, 0, 0, 0);
}

esp_err_t imv2_led_blink(uint8_t r, uint8_t g, uint8_t b,
                         uint32_t on_ms, uint32_t off_ms) {
    if (on_ms == 0 || off_ms == 0) return ESP_ERR_INVALID_ARG;
    return start(r, g, b, on_ms, off_ms);
}

esp_err_t imv2_led_set_brightness(uint8_t brightness) {
    if (!s_lock) return ESP_ERR_INVALID_STATE;
    xSemaphoreTake(s_lock, portMAX_DELAY);
    s_brightness = brightness;
    esp_err_t err = apply(s_lit);
    xSemaphoreGive(s_lock);
    return err;
}
