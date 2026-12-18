/* Bloque firmlab-espnow (FirmLab, Etapa 23): ver include/firmlab_espnow.h. */
#include "firmlab_espnow.h"

#include <string.h>
#include "esp_event.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_now.h"
#include "esp_wifi.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"

static const char *TAG = "espnow";

const uint8_t FIRMLAB_ESPNOW_BROADCAST[6] = {0xff, 0xff, 0xff, 0xff, 0xff, 0xff};

static QueueHandle_t s_rx;     /* firmlab_espnow_msg_t */
static QueueHandle_t s_sent;   /* bool: el acuse de la última trama */
static uint8_t s_channel;

/*
 * Los dos callbacks corren en la tarea del Wi-Fi, de prioridad alta («Receiving ESP-NOW Data»:
 * nada largo ahí). Solo copian a una cola y vuelven; el programa lee la cola en su propia tarea.
 */
static void on_sent(const esp_now_send_info_t *info, esp_now_send_status_t status) {
    (void)info;
    bool acked = status == ESP_NOW_SEND_SUCCESS;
    xQueueOverwrite(s_sent, &acked);
}

static void on_recv(const esp_now_recv_info_t *info, const uint8_t *data, int len) {
    if (info == NULL || data == NULL || len <= 0) return;
    firmlab_espnow_msg_t msg = {0};
    memcpy(msg.from, info->src_addr, 6);   /* info vale solo dentro del callback */
    msg.len = (uint8_t)(len > FIRMLAB_ESPNOW_MAX_DATA ? FIRMLAB_ESPNOW_MAX_DATA : len);
    memcpy(msg.data, data, msg.len);
    msg.rssi = info->rx_ctrl ? (int8_t)info->rx_ctrl->rssi : 0;
    xQueueSend(s_rx, &msg, 0);             /* cola llena: se pierde, como en el aire */
}

static esp_err_t ok_or_done(esp_err_t err) {
    return err == ESP_ERR_INVALID_STATE ? ESP_OK : err;   /* ya estaba hecho */
}

esp_err_t firmlab_espnow_start(const uint8_t own_mac[6], uint8_t channel) {
    if (channel < 1 || channel > 13) return ESP_ERR_INVALID_ARG;
    s_channel = channel;
    s_rx = xQueueCreate(8, sizeof(firmlab_espnow_msg_t));
    s_sent = xQueueCreate(1, sizeof(bool));
    if (!s_rx || !s_sent) return ESP_ERR_NO_MEM;

    ESP_ERROR_CHECK_WITHOUT_ABORT(ok_or_done(esp_netif_init()));
    ESP_ERROR_CHECK_WITHOUT_ABORT(ok_or_done(esp_event_loop_create_default()));
    wifi_init_config_t cfg = WIFI_INIT_CONFIG_DEFAULT();
    esp_err_t err = esp_wifi_init(&cfg);
    if (err != ESP_OK) return err;
    esp_wifi_set_storage(WIFI_STORAGE_RAM);
    esp_wifi_set_mode(WIFI_MODE_STA);
    /* La MAC se cambia con la interfaz apagada: antes de esp_wifi_start(). */
    if (own_mac && (err = esp_wifi_set_mac(WIFI_IF_STA, own_mac)) != ESP_OK) return err;
    if ((err = esp_wifi_start()) != ESP_OK) return err;
    /* Sin red a la que conectarse, el canal lo fija el programa: el mismo en las dos placas. */
    if ((err = esp_wifi_set_channel(channel, WIFI_SECOND_CHAN_NONE)) != ESP_OK) return err;

    if ((err = esp_now_init()) != ESP_OK) return err;
    esp_now_register_send_cb(on_sent);
    esp_now_register_recv_cb(on_recv);
    uint8_t mac[6];
    esp_wifi_get_mac(WIFI_IF_STA, mac);
    ESP_LOGI(TAG, "listo en el canal %u, MAC %02x:%02x:%02x:%02x:%02x:%02x", channel, mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
    return ESP_OK;
}

esp_err_t firmlab_espnow_add_peer(const uint8_t mac[6]) {
    if (esp_now_is_peer_exist(mac)) return ESP_OK;
    esp_now_peer_info_t peer = {0};
    memcpy(peer.peer_addr, mac, 6);
    peer.channel = s_channel;   /* el de la placa: si no, ESP_ERR_ESPNOW_CHAN al enviar */
    peer.ifidx = WIFI_IF_STA;
    peer.encrypt = false;       /* con clave (lmk) caben menos pares: ver «Security» */
    return esp_now_add_peer(&peer);
}

esp_err_t firmlab_espnow_send(const uint8_t mac[6], const void *data, size_t len) {
    if (len == 0 || len > FIRMLAB_ESPNOW_MAX_DATA) return ESP_ERR_INVALID_SIZE;
    xQueueReset(s_sent);
    return esp_now_send(mac, (const uint8_t *)data, len);
}

bool firmlab_espnow_wait_sent(uint32_t timeout_ms, bool *acked) {
    bool ok = false;
    if (xQueueReceive(s_sent, &ok, pdMS_TO_TICKS(timeout_ms)) != pdTRUE) return false;
    if (acked) *acked = ok;
    return true;
}

bool firmlab_espnow_receive(firmlab_espnow_msg_t *out, uint32_t timeout_ms) {
    return xQueueReceive(s_rx, out, pdMS_TO_TICKS(timeout_ms)) == pdTRUE;
}
