/*
 * firmlab_wifi.c: ver firmlab_wifi.h. Bloque firmlab-wifi (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio.
 */
#include <string.h>
#include "firmlab_wifi.h"
#include "esp_event.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_timer.h"
#include "esp_wifi.h"
#include "freertos/FreeRTOS.h"
#include "freertos/event_groups.h"

static const char *TAG = "firmlab_wifi";
#define CONNECTED_BIT BIT0
#define FIRST_BACKOFF_MS 500

static EventGroupHandle_t s_events = NULL;
static esp_timer_handle_t s_retry_timer = NULL;
static esp_netif_t *s_netif = NULL;
static uint32_t s_backoff_ms = FIRST_BACKOFF_MS;
static uint32_t s_max_backoff_ms = 30000;
static uint32_t s_disconnections = 0;
static bool s_stopping = false;

static void retry(void *arg) {
    (void)arg;
    esp_wifi_connect();
}

static void on_event(void *arg, esp_event_base_t base, int32_t id, void *data) {
    (void)arg;
    if (base == WIFI_EVENT && id == WIFI_EVENT_STA_START) {
        esp_wifi_connect();
    } else if (base == WIFI_EVENT && id == WIFI_EVENT_STA_DISCONNECTED) {
        const wifi_event_sta_disconnected_t *info = data;
        if (xEventGroupGetBits(s_events) & CONNECTED_BIT) {
            s_disconnections++;
        }
        xEventGroupClearBits(s_events, CONNECTED_BIT);
        if (s_stopping) return;
        /* El motivo (reason) dice mucho: 201 = no encontró la red, 15 = clave equivocada. */
        ESP_LOGW(TAG, "sin conexión (motivo %d); reintento en %lu ms", info->reason, (unsigned long)s_backoff_ms);
        esp_timer_start_once(s_retry_timer, (uint64_t)s_backoff_ms * 1000);
        s_backoff_ms = s_backoff_ms * 2 > s_max_backoff_ms ? s_max_backoff_ms : s_backoff_ms * 2;
    } else if (base == IP_EVENT && id == IP_EVENT_STA_GOT_IP) {
        const ip_event_got_ip_t *ip = data;
        ESP_LOGI(TAG, "IP " IPSTR, IP2STR(&ip->ip_info.ip));
        s_backoff_ms = FIRST_BACKOFF_MS;
        xEventGroupSetBits(s_events, CONNECTED_BIT);
    }
}

esp_err_t firmlab_wifi_start(const firmlab_wifi_config_t *config) {
    if (config == NULL || config->ssid == NULL) return ESP_ERR_INVALID_ARG;
    if (config->max_backoff_ms) s_max_backoff_ms = config->max_backoff_ms;
    s_stopping = false;
    s_events = xEventGroupCreate();

    ESP_ERROR_CHECK(esp_netif_init());
    /* El bucle de eventos por defecto puede existir ya (otro bloque lo creó): no es un error. */
    esp_err_t err = esp_event_loop_create_default();
    if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) return err;
    s_netif = esp_netif_create_default_wifi_sta();

    const esp_timer_create_args_t timer = {.callback = retry, .name = "wifi_retry"};
    ESP_ERROR_CHECK(esp_timer_create(&timer, &s_retry_timer));

    wifi_init_config_t init = WIFI_INIT_CONFIG_DEFAULT();
    ESP_ERROR_CHECK(esp_wifi_init(&init));
    ESP_ERROR_CHECK(esp_event_handler_register(WIFI_EVENT, ESP_EVENT_ANY_ID, on_event, NULL));
    ESP_ERROR_CHECK(esp_event_handler_register(IP_EVENT, IP_EVENT_STA_GOT_IP, on_event, NULL));

    wifi_config_t wifi = {0};
    strncpy((char *)wifi.sta.ssid, config->ssid, sizeof(wifi.sta.ssid) - 1);
    if (config->password) strncpy((char *)wifi.sta.password, config->password, sizeof(wifi.sta.password) - 1);
    /* No aceptar redes más débiles que WPA2: una red abierta con el mismo nombre no sirve. */
    wifi.sta.threshold.authmode = WIFI_AUTH_WPA2_PSK;
    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));
    ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_STA, &wifi));
    return esp_wifi_start();
}

bool firmlab_wifi_wait_connected(uint32_t timeout_ms) {
    if (s_events == NULL) return false;
    EventBits_t bits = xEventGroupWaitBits(s_events, CONNECTED_BIT, pdFALSE, pdTRUE, pdMS_TO_TICKS(timeout_ms));
    return (bits & CONNECTED_BIT) != 0;
}

bool firmlab_wifi_connected(void) {
    return s_events != NULL && (xEventGroupGetBits(s_events) & CONNECTED_BIT) != 0;
}

uint32_t firmlab_wifi_disconnections(void) {
    return s_disconnections;
}

void firmlab_wifi_stop(void) {
    s_stopping = true;
    if (s_retry_timer) esp_timer_stop(s_retry_timer);
    esp_wifi_disconnect();
    esp_wifi_stop();
    esp_event_handler_unregister(WIFI_EVENT, ESP_EVENT_ANY_ID, on_event);
    esp_event_handler_unregister(IP_EVENT, IP_EVENT_STA_GOT_IP, on_event);
    esp_wifi_deinit();
    if (s_netif) {
        esp_netif_destroy_default_wifi(s_netif);
        s_netif = NULL;
    }
    if (s_retry_timer) {
        esp_timer_delete(s_retry_timer);
        s_retry_timer = NULL;
    }
}
