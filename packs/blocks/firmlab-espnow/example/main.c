/*
 * Ejemplo del bloque firmlab-espnow: dos placas sin router.
 *
 * Compila el mismo programa dos veces, con NODE_ID 1 y 2 (en este archivo o con -DNODE_ID=2).
 * Cada placa toma la MAC inventada 02:00:00:00:00:0<NODE_ID>, se empareja con la otra y con la
 * difusión, y cada segundo le manda a la otra un contador; cada cinco, una difusión. Imprime el
 * acuse de cada envío y lo que recibe.
 */
#include <stdio.h>
#include <string.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "nvs_flash.h"
#include "firmlab_espnow.h"

#ifndef NODE_ID
#define NODE_ID 1
#endif
#define ESPNOW_CHANNEL 1   /* el mismo en las dos placas */

static const uint8_t MAC_1[6] = {0x02, 0x00, 0x00, 0x00, 0x00, 0x01};
static const uint8_t MAC_2[6] = {0x02, 0x00, 0x00, 0x00, 0x00, 0x02};

static void receiver(void *arg) {
    (void)arg;
    firmlab_espnow_msg_t msg;
    for (;;) {
        if (!firmlab_espnow_receive(&msg, portMAX_DELAY)) continue;
        printf("recibido de %02x:%02x:%02x:%02x:%02x:%02x (%d dBm, %u B): %.*s\n", msg.from[0], msg.from[1], msg.from[2], msg.from[3],
               msg.from[4], msg.from[5], msg.rssi, msg.len, msg.len, (const char *)msg.data);
    }
}

void app_main(void) {
    esp_err_t err = nvs_flash_init();
    if (err == ESP_ERR_NVS_NO_FREE_PAGES || err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        nvs_flash_erase();   /* la partición NVS, no la flash entera */
        nvs_flash_init();
    }
    const uint8_t *own = NODE_ID == 1 ? MAC_1 : MAC_2;
    const uint8_t *other = NODE_ID == 1 ? MAC_2 : MAC_1;
    if (firmlab_espnow_start(own, ESPNOW_CHANNEL) != ESP_OK) return;
    firmlab_espnow_add_peer(other);
    firmlab_espnow_add_peer(FIRMLAB_ESPNOW_BROADCAST);
    xTaskCreate(receiver, "espnow_rx", 4096, NULL, 5, NULL);

    for (unsigned seq = 0;; seq++) {
        char text[48];
        int n = snprintf(text, sizeof text, "nodo %d #%u", NODE_ID, seq);
        bool broadcast = seq % 5 == 4;
        if (firmlab_espnow_send(broadcast ? FIRMLAB_ESPNOW_BROADCAST : other, text, (size_t)n) == ESP_OK) {
            bool acked = false;
            if (!firmlab_espnow_wait_sent(100, &acked)) printf("#%u: sin callback\n", seq);
            else if (broadcast) printf("#%u difusión: en el aire (nadie acusa una difusión)\n", seq);
            else printf("#%u: %s\n", seq, acked ? "acuse de la otra radio" : "sin acuse (¿apagada, lejos o en otro canal?)");
        }
        vTaskDelay(pdMS_TO_TICKS(1000));
    }
}
