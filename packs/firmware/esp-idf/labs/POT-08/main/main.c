// POT-08 en ESP-IDF: carga por Qi. QI_ON (/CHG del BQ51013B) GPIO4; STAT del MCP73831 GPIO5.
#include <driver/gpio.h>
#include <esp_timer.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <stdio.h>

#define QI_ON GPIO_NUM_4
#define STAT GPIO_NUM_5

static void input_pullup(gpio_num_t pin) {
    const gpio_config_t cfg = {.pin_bit_mask = 1ULL << pin, .mode = GPIO_MODE_INPUT, .pull_up_en = GPIO_PULLUP_ENABLE};
    ESP_ERROR_CHECK(gpio_config(&cfg));
}

void app_main(void) {
    input_pullup(QI_ON);                         // drenador abierto: necesita quien lo suba
    input_pullup(STAT);
    bool was = false;
    int losses = 0;
    int64_t since = 0;
    for (unsigned tenths = 0;; tenths++) {
        const bool on = gpio_get_level(QI_ON) == 0;
        if (on != was) {
            vTaskDelay(pdMS_TO_TICKS(200));      // al apoyarlo, la bobina se conecta y se corta
            if ((gpio_get_level(QI_ON) == 0) == on) {
                was = on;
                since = esp_timer_get_time();
                if (!on) losses++;
                printf("qi: %s\n", on ? "recibe energia" : "sin energia");
                if (losses >= 3) printf("qi: revisa la posicion y que no haya metal\n");
            }
        }
        if (tenths % 20 == 0) {
            if (was) printf("qi: %d s, %s\n", (int)((esp_timer_get_time() - since) / 1000000), gpio_get_level(STAT) ? "completa" : "cargando");
            else printf("qi: esperando\n");
        }
        vTaskDelay(pdMS_TO_TICKS(100));
    }
}
