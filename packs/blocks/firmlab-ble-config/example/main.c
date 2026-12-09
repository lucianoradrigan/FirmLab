/* Ejemplo mínimo del bloque firmlab-ble-config: recibe una Config por BLE, la guarda en la NVS
 * y contesta con un ConfigAck (protobuf, bloque telemetry-proto). */
#include <stdio.h>
#include <string.h>
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "firmlab_ble_config.h"
#include "firmlab_nvs_config.h"
#include "telemetry_pb.h"

static QueueHandle_t s_queue;
typedef struct {
    uint8_t data[128];
    size_t len;
} packet_t;

static void on_config(const uint8_t *data, size_t len, void *ctx) {
    (void)ctx;
    packet_t p = {.len = len};
    memcpy(p.data, data, len < sizeof p.data ? len : sizeof p.data);
    xQueueSend(s_queue, &p, 0);   /* nada pesado en la tarea de NimBLE */
}

void app_main(void) {
    firmlab_nvs_init();
    s_queue = xQueueCreate(4, sizeof(packet_t));
    firmlab_ble_config_start("firmlab-nodo-1", on_config, NULL);
    packet_t p;
    for (;;) {
        if (xQueueReceive(s_queue, &p, portMAX_DELAY) != pdTRUE) continue;
        telemetry_config_t cfg;
        telemetry_config_ack_t ack = {0};
        strcpy(ack.node, "nodo-1");
        if (telemetry_config_decode(p.data, p.len, &cfg)) {
            firmlab_node_config_t node = {.version = cfg.version, .protocol = (uint8_t)cfg.protocol,
                                          .send_interval_ms = cfg.send_interval_ms, .sleep_s = cfg.sleep_s,
                                          .window = (uint16_t)cfg.window};
            strncpy(node.topic, cfg.topic, sizeof node.topic - 1);
            ack.applied = firmlab_nvs_config_save(&node) == ESP_OK;
            ack.version = cfg.version;
            printf("config v%lu: cada %lu ms\n", (unsigned long)cfg.version, (unsigned long)cfg.send_interval_ms);
        }
        uint8_t out[48];
        size_t n = telemetry_config_ack_encode(&ack, out, sizeof out);
        firmlab_ble_config_ack(out, n);
    }
}
