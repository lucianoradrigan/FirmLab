/*
 * firmlab_espnow: tramas entre ESP32 sin router (ESP-NOW).
 *
 * Bloque firmlab-espnow (FirmLab, Etapa 23). Código propio. Los datos de ESP-NOW vienen de la
 * guía oficial de Espressif (ESP-IDF v5.5.5, API Reference ▸ Networking ▸ ESP-NOW) y de su header
 * esp_now.h; los apartados se citan donde se usan.
 *
 * SIN ROUTER, PERO EN EL MISMO CANAL
 *     ESP-NOW manda tramas de radio a radio, sin punto de acceso ni IP. Las dos placas tienen que
 *     estar en el mismo canal de Wi-Fi («Add Paired Device»: el canal del par es 0, el actual, o
 *     el canal en que está la placa; si no coincide, esp_now_send() falla con ESP_ERR_ESPNOW_CHAN).
 *
 * 250 BYTES POR TRAMA
 *     ESP_NOW_MAX_DATA_LEN = 250 en la versión 1.0; la 2.0 acepta 1470, pero una placa con la
 *     1.0 descarta las tramas más largas («Frame Format»). Este bloque se queda en 250.
 *
 * EL ACUSE ES DE LA RADIO, NO DE TU PROGRAMA
 *     El callback de envío dice ESP_NOW_SEND_SUCCESS si la trama se recibió en la capa MAC; la
 *     guía advierte que eso no garantiza que la aplicación la reciba («Send ESP-NOW Data»). Una
 *     difusión (FF:FF:FF:FF:FF:FF) nadie la acusa: su callback no dice si alguien la oyó.
 *
 * MAC INVENTADAS
 *     Los ejemplos ponen a cada placa una MAC administrada localmente (02:00:00:00:00:0N), para
 *     no escribir nunca la MAC de fábrica de una placa en un programa ni en un lab.
 */
#ifndef FIRMLAB_ESPNOW_H
#define FIRMLAB_ESPNOW_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

/** Datos por trama que acepta cualquier versión de ESP-NOW (ESP_NOW_MAX_DATA_LEN, v1.0). */
#define FIRMLAB_ESPNOW_MAX_DATA 250

extern const uint8_t FIRMLAB_ESPNOW_BROADCAST[6];

/** Lo que llegó: de quién, cuántos bytes, los bytes y la potencia con que se oyó (dBm). */
typedef struct {
    uint8_t from[6];
    uint8_t len;
    uint8_t data[FIRMLAB_ESPNOW_MAX_DATA];
    int8_t rssi;
} firmlab_espnow_msg_t;

/**
 * Enciende la radio en modo estación (sin conectarse a ninguna red) en `channel` (1–13) y
 * arranca ESP-NOW. `own_mac` (o NULL para la de fábrica) es la MAC que usará la placa: tiene que
 * ser de unidifusión y administrada localmente (primer byte 0x02, 0x06, 0x0A…). Llama antes a
 * nvs_flash_init(): el Wi-Fi guarda su calibración ahí.
 */
esp_err_t firmlab_espnow_start(const uint8_t own_mac[6], uint8_t channel);

/** Empareja una MAC (o FIRMLAB_ESPNOW_BROADCAST, que también hay que agregar) en el canal de start. */
esp_err_t firmlab_espnow_add_peer(const uint8_t mac[6]);

/**
 * Pone una trama en el aire. ESP_ERR_INVALID_SIZE si pasa de 250 bytes (no se manda nada).
 * ESP_OK quiere decir «salió», no «llegó»: para eso, firmlab_espnow_wait_sent().
 */
esp_err_t firmlab_espnow_send(const uint8_t mac[6], const void *data, size_t len);

/**
 * Espera el callback de envío de la última trama: true si llegó a tiempo, y en *acked si la
 * radio del otro lado la acusó (siempre true en una difusión).
 */
bool firmlab_espnow_wait_sent(uint32_t timeout_ms, bool *acked);

/** Saca de la cola la próxima trama recibida, esperando hasta timeout_ms. */
bool firmlab_espnow_receive(firmlab_espnow_msg_t *out, uint32_t timeout_ms);

#ifdef __cplusplus
}
#endif

#endif
