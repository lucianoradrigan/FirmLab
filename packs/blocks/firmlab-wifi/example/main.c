/* Ejemplo mínimo del bloque firmlab-wifi: conectarse y contar las caídas. Apaga el router un
 * rato y míralo reconectarse. */
#include <stdio.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "nvs_flash.h"
#include "firmlab_wifi.h"
#include "net_config.h"

void app_main(void) {
    nvs_flash_init();
    const firmlab_wifi_config_t config = {.ssid = NET_WIFI_SSID, .password = NET_WIFI_PASSWORD, .max_backoff_ms = 8000};
    if (firmlab_wifi_start(&config) != ESP_OK) return;
    for (;;) {
        bool up = firmlab_wifi_wait_connected(5000);
        printf("Wi-Fi %s, caídas: %lu\n", up ? "conectado" : "sin conexión", (unsigned long)firmlab_wifi_disconnections());
        vTaskDelay(pdMS_TO_TICKS(5000));
    }
}
