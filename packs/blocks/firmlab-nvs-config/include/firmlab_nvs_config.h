/*
 * firmlab_nvs_config: guardar la configuración del nodo en la NVS, con versión.
 *
 * Bloque firmlab-nvs-config (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio (componente nebulaedge_config_store).
 *
 * POR QUÉ
 *     La NVS (non-volatile storage) es una partición de la flash con pares clave → valor que
 *     sobreviven a un reinicio y al deep sleep. Al despertar, la ESP32 arranca de cero: si la
 *     configuración (intervalo de envío, protocolo, tópico) no quedó guardada, el nodo no sabe
 *     qué hacer hasta que alguien se la vuelva a mandar.
 *
 * VERSIÓN Y TAMAÑO
 *     Se guarda un struct entero como blob. Junto con él van dos cosas: la versión de la
 *     configuración (la sube quien la cambia; sirve para saber si una que llega es nueva) y el
 *     tamaño del struct. Si el firmware nuevo cambió el struct, el tamaño no calza y la copia
 *     vieja se ignora en vez de leerse mal.
 */
#ifndef FIRMLAB_NVS_CONFIG_H
#define FIRMLAB_NVS_CONFIG_H

#include <stdint.h>
#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

/* La configuración de un nodo de telemetría. Agrega campos al final. */
typedef struct {
    uint32_t version;          /* sube con cada cambio */
    uint8_t protocol;          /* 0 MQTT, 1 UDP, 2 TCP, 3 BLE */
    uint32_t send_interval_ms; /* cada cuánto se envía */
    uint32_t sleep_s;          /* 0 = siempre despierto; >0 = deep sleep entre ventanas */
    uint16_t window;           /* mensajes por ventana antes de dormir */
    char topic[48];            /* tópico MQTT o "host:puerto" de UDP/TCP */
} firmlab_node_config_t;

/* Inicializa la partición NVS (y la borra si su formato es de otra versión de ESP-IDF). */
esp_err_t firmlab_nvs_init(void);

esp_err_t firmlab_nvs_config_save(const firmlab_node_config_t *config);
/* ESP_ERR_NOT_FOUND si no hay ninguna guardada o si es de otro tamaño. */
esp_err_t firmlab_nvs_config_load(firmlab_node_config_t *config);
esp_err_t firmlab_nvs_config_clear(void);

#ifdef __cplusplus
}
#endif

#endif /* FIRMLAB_NVS_CONFIG_H */
