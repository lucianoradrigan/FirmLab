/* Ejemplo mínimo del bloque firmlab-mqtt: publica un contador cada 2 s y escucha órdenes. */
#include <stdio.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "nvs_flash.h"
#include "firmlab_wifi.h"
#include "firmlab_mqtt.h"
#include "net_config.h"

static void on_command(const char *topic, size_t topic_len, const uint8_t *data, size_t len, void *ctx) {
    (void)ctx;
    printf("orden en %.*s: %.*s\n", (int)topic_len, topic, (int)len, (const char *)data);
}

void app_main(void) {
    nvs_flash_init();
    const firmlab_wifi_config_t wifi = {.ssid = NET_WIFI_SSID, .password = NET_WIFI_PASSWORD};
    firmlab_wifi_start(&wifi);
    if (!firmlab_wifi_wait_connected(20000)) return;
    const firmlab_mqtt_config_t mqtt = {.uri = NET_BROKER_URI, .node = "nodo-1"};
    firmlab_mqtt_start(&mqtt);
    firmlab_mqtt_subscribe("firmlab/nodo-1/orden", 1, on_command, NULL);
    char topic[64];
    firmlab_mqtt_topic(topic, sizeof topic, "nodo-1", "telemetria");
    for (unsigned seq = 0;; seq++) {
        char payload[32];
        int n = snprintf(payload, sizeof payload, "{\"seq\":%u}", seq);
        firmlab_mqtt_publish(topic, payload, (size_t)n, 0, false);
        vTaskDelay(pdMS_TO_TICKS(2000));
    }
}
