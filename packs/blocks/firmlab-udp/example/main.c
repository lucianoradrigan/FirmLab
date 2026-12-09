/* Ejemplo mínimo del bloque firmlab-udp: un datagrama por segundo con su número de secuencia. */
#include <stdio.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "nvs_flash.h"
#include "firmlab_wifi.h"
#include "firmlab_udp.h"
#include "net_config.h"

void app_main(void) {
    nvs_flash_init();
    const firmlab_wifi_config_t wifi = {.ssid = NET_WIFI_SSID, .password = NET_WIFI_PASSWORD};
    firmlab_wifi_start(&wifi);
    if (!firmlab_wifi_wait_connected(20000)) return;
    firmlab_udp_t udp;
    if (firmlab_udp_open(&udp, NET_SERVER_IP, 5005) != ESP_OK) return;
    for (unsigned seq = 0;; seq++) {
        char msg[32];
        int n = snprintf(msg, sizeof msg, "seq=%u", seq);
        firmlab_udp_send(&udp, msg, (size_t)n);
        vTaskDelay(pdMS_TO_TICKS(1000));
    }
}
