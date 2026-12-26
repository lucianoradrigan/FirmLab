// MOD-02 en ESP-IDF: por qué se reinició. Cuenta los arranques en la memoria RTC y dice el motivo.
// Órdenes por la consola, una letra: r (reset) · n (puntero nulo) · c (cuelgue)
#include <esp_attr.h>
#include <esp_system.h>
#include <esp_task_wdt.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <stdio.h>

#define MAGIC 0x46524D4C
static RTC_NOINIT_ATTR uint32_t magic, boots;   // no se borran con un reset; sí al quitar la alimentación

static const char *why(esp_reset_reason_t r) {
    switch (r) {
    case ESP_RST_POWERON: return "encendido o boton EN";
    case ESP_RST_SW: return "lo pidio el programa";
    case ESP_RST_PANIC: return "el programa fallo (panico)";
    case ESP_RST_INT_WDT:
    case ESP_RST_TASK_WDT:
    case ESP_RST_WDT: return "perro guardian: se colgo";
    case ESP_RST_BROWNOUT: return "brownout: bajo la tension";
    case ESP_RST_DEEPSLEEP: return "desperto del sueno profundo";
    default: return "otro";
    }
}

typedef struct { int value; } sensor_t;
static sensor_t *volatile sensor = NULL;

void app_main(void) {
    if (magic != MAGIC) boots = 0;
    magic = MAGIC;
    boots++;
    const esp_reset_reason_t r = esp_reset_reason();
    printf("arranque %lu: %s (%d)\n", (unsigned long)boots, why(r), r);

    const esp_task_wdt_config_t wdt = {.timeout_ms = 3000, .idle_core_mask = 0, .trigger_panic = true};
    ESP_ERROR_CHECK(esp_task_wdt_reconfigure(&wdt));
    ESP_ERROR_CHECK(esp_task_wdt_add(NULL));     // esta tarea tiene 3 s para avisar que sigue viva

    for (unsigned tenths = 0;; tenths++) {
        esp_task_wdt_reset();
        if (tenths % 10 == 0) printf("sigo vivo, %u s\n", tenths / 10);
        const int order = getchar();             // sin nada que leer, EOF: no espera
        if (order == 'r') esp_restart();
        if (order == 'n') printf("%d\n", sensor->value);
        if (order == 'c') while (true) {}
        vTaskDelay(pdMS_TO_TICKS(100));
    }
}
