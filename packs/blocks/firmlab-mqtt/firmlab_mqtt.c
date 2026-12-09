/*
 * firmlab_mqtt.c: ver firmlab_mqtt.h. Bloque firmlab-mqtt (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio.
 */
#include <stdio.h>
#include <string.h>
#include "firmlab_mqtt.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/event_groups.h"
#include "mqtt_client.h"

static const char *TAG = "firmlab_mqtt";
#define CONNECTED_BIT BIT0
#define MAX_SUBS 8

static esp_mqtt_client_handle_t s_client = NULL;
static EventGroupHandle_t s_events = NULL;
static char s_status_topic[64];
static struct {
    char filter[64];
    int qos;
    firmlab_mqtt_handler_t handler;
    void *ctx;
} s_subs[MAX_SUBS];
static int s_n_subs = 0;

static void on_event(void *arg, esp_event_base_t base, int32_t id, void *data) {
    (void)arg;
    (void)base;
    esp_mqtt_event_handle_t ev = data;
    switch ((esp_mqtt_event_id_t)id) {
        case MQTT_EVENT_CONNECTED:
            ESP_LOGI(TAG, "conectado al broker");
            /* "online" retenido: pisa el "offline" de la última voluntad. */
            esp_mqtt_client_publish(s_client, s_status_topic, "online", 0, 1, 1);
            for (int i = 0; i < s_n_subs; i++) {
                esp_mqtt_client_subscribe_single(s_client, s_subs[i].filter, s_subs[i].qos);
            }
            xEventGroupSetBits(s_events, CONNECTED_BIT);
            break;
        case MQTT_EVENT_DISCONNECTED:
            ESP_LOGW(TAG, "sin broker; esp-mqtt reintenta solo");
            xEventGroupClearBits(s_events, CONNECTED_BIT);
            break;
        case MQTT_EVENT_DATA:
            /* Un mensaje más grande que el buffer llega en trozos: este bloque no los arma. */
            if (ev->total_data_len != ev->data_len) {
                ESP_LOGW(TAG, "mensaje de %d bytes en trozos: se descarta", ev->total_data_len);
                break;
            }
            for (int i = 0; i < s_n_subs; i++) {
                if (firmlab_mqtt_topic_matches(s_subs[i].filter, ev->topic, (size_t)ev->topic_len)) {
                    s_subs[i].handler(ev->topic, (size_t)ev->topic_len, (const uint8_t *)ev->data,
                                      (size_t)ev->data_len, s_subs[i].ctx);
                }
            }
            break;
        case MQTT_EVENT_ERROR:
            ESP_LOGE(TAG, "error de MQTT o de la conexión TCP");
            break;
        default:
            break;
    }
}

esp_err_t firmlab_mqtt_start(const firmlab_mqtt_config_t *config) {
    if (config == NULL || config->uri == NULL || config->node == NULL) return ESP_ERR_INVALID_ARG;
    s_events = xEventGroupCreate();
    firmlab_mqtt_topic(s_status_topic, sizeof s_status_topic, config->node, "estado");
    const esp_mqtt_client_config_t mqtt = {
        .broker.address.uri = config->uri,
        .credentials.client_id = config->node,
        .session.last_will = {.topic = s_status_topic, .msg = "offline", .qos = 1, .retain = 1},
        .session.keepalive = 15,   /* si el broker no oye nada en 1,5 × 15 s, publica la LWT */
    };
    s_client = esp_mqtt_client_init(&mqtt);
    if (s_client == NULL) return ESP_FAIL;
    esp_mqtt_client_register_event(s_client, ESP_EVENT_ANY_ID, on_event, NULL);
    return esp_mqtt_client_start(s_client);
}

bool firmlab_mqtt_wait_connected(uint32_t timeout_ms) {
    if (s_events == NULL) return false;
    return (xEventGroupWaitBits(s_events, CONNECTED_BIT, pdFALSE, pdTRUE, pdMS_TO_TICKS(timeout_ms)) & CONNECTED_BIT) != 0;
}

int firmlab_mqtt_publish(const char *topic, const void *data, size_t len, int qos, bool retain) {
    if (s_client == NULL) return -1;
    return esp_mqtt_client_publish(s_client, topic, (const char *)data, (int)len, qos, retain ? 1 : 0);
}

esp_err_t firmlab_mqtt_subscribe(const char *filter, int qos, firmlab_mqtt_handler_t handler, void *ctx) {
    if (s_n_subs == MAX_SUBS || strlen(filter) >= sizeof s_subs[0].filter) return ESP_ERR_NO_MEM;
    strcpy(s_subs[s_n_subs].filter, filter);
    s_subs[s_n_subs].qos = qos;
    s_subs[s_n_subs].handler = handler;
    s_subs[s_n_subs].ctx = ctx;
    s_n_subs++;
    if (s_client && (xEventGroupGetBits(s_events) & CONNECTED_BIT)) {
        esp_mqtt_client_subscribe_single(s_client, filter, qos);
    }
    return ESP_OK;
}

void firmlab_mqtt_stop(void) {
    if (s_client == NULL) return;
    /* Despedirse bien: "offline" a mano, porque una desconexión limpia no dispara la LWT. */
    esp_mqtt_client_publish(s_client, s_status_topic, "offline", 0, 1, 1);
    esp_mqtt_client_stop(s_client);
    esp_mqtt_client_destroy(s_client);
    s_client = NULL;
    s_n_subs = 0;
}
