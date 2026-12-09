/*
 * firmlab_deep_sleep.c: ver firmlab_deep_sleep.h. Bloque firmlab-deep-sleep (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio.
 */
#include "firmlab_deep_sleep.h"
#include "driver/rtc_io.h"
#include "esp_attr.h"
#include "esp_log.h"
#include "esp_sleep.h"
#include "esp_rtc_time.h"

static const char *TAG = "firmlab_sleep";

/* Sobreviven al deep sleep (no a un corte de energía ni a un reset). */
static RTC_DATA_ATTR uint32_t s_cycle = 0;
static RTC_DATA_ATTR uint64_t s_sleep_start_us = 0;

void firmlab_deep_sleep_wake_info(firmlab_wake_info_t *info) {
    switch (esp_sleep_get_wakeup_cause()) {
        case ESP_SLEEP_WAKEUP_TIMER: info->reason = FIRMLAB_WAKE_TIMER; break;
        case ESP_SLEEP_WAKEUP_EXT0:
        case ESP_SLEEP_WAKEUP_EXT1: info->reason = FIRMLAB_WAKE_GPIO; break;
        case ESP_SLEEP_WAKEUP_UNDEFINED: info->reason = FIRMLAB_WAKE_POWER_ON; break;
        default: info->reason = FIRMLAB_WAKE_OTHER; break;
    }
    if (info->reason == FIRMLAB_WAKE_POWER_ON) {
        s_cycle = 0;
        s_sleep_start_us = 0;
    }
    info->cycle = s_cycle;
    /* esp_rtc_get_time_us() es el reloj del RTC: sigue contando mientras se duerme. */
    info->slept_us = s_sleep_start_us ? (int64_t)(esp_rtc_get_time_us() - s_sleep_start_us) : 0;
}

void firmlab_deep_sleep_for(uint64_t sleep_us, int wake_gpio) {
    esp_sleep_enable_timer_wakeup(sleep_us);
    if (wake_gpio >= 0) {
        /* ext0: un solo pin RTC; el pull-up lo mantiene el dominio RTC mientras se duerme. */
        rtc_gpio_pullup_en(wake_gpio);
        esp_sleep_enable_ext0_wakeup(wake_gpio, 0);
    }
    s_cycle++;
    s_sleep_start_us = esp_rtc_get_time_us();
    ESP_LOGI(TAG, "a dormir %llu ms (ciclo %lu)", (unsigned long long)(sleep_us / 1000), (unsigned long)s_cycle);
    esp_deep_sleep_start();
}
