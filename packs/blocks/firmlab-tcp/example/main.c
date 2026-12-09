/* Ejemplo mínimo del bloque firmlab-tcp: mensajes con marco de largo; si se corta, reconecta. */
#include <stdio.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "nvs_flash.h"
#include "firmlab_wifi.h"
#include "firmlab_tcp.h"
#include "net_config.h"

void app_main(void) {
    nvs_flash_init();
    const firmlab_wifi_config_t wifi = {.ssid = NET_WIFI_SSID, .password = NET_WIFI_PASSWORD};
    firmlab_wifi_start(&wifi);
    if (!firmlab_wifi_wait_connected(20000)) return;
    firmlab_tcp_t tcp = {.sock = -1};
    firmlab_tcp_connect(&tcp, NET_SERVER_IP, 5006, 3000);
    for (unsigned seq = 0;; seq++) {
        char msg[32];
        int n = snprintf(msg, sizeof msg, "seq=%u", seq);
        if (firmlab_tcp_send_frame(&tcp, msg, (size_t)n) != ESP_OK) {
            firmlab_tcp_reconnect(&tcp, 3000);
        }
        vTaskDelay(pdMS_TO_TICKS(1000));
    }
}
