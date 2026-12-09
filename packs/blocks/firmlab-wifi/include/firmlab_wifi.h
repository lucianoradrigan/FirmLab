/*
 * firmlab_wifi: la ESP32 como estación Wi-Fi que se reconecta sola.
 *
 * Bloque firmlab-wifi (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio (componente nebulaedge_wifi).
 *
 * EVENTOS, NO ESPERAS
 *     El Wi-Fi de ESP-IDF avisa por eventos: STA_START (la radio arrancó), STA_DISCONNECTED
 *     (se cayó o no pudo entrar) e IP_EVENT_STA_GOT_IP (ya hay dirección: recién ahí se puede
 *     abrir un socket o conectarse a un broker). Este bloque escucha esos eventos y deja el
 *     estado en un event group que cualquier tarea puede consultar.
 *
 * RECONEXIÓN CON ESPERA CRECIENTE
 *     Si la red se cae, reintentar en un bucle apretado gasta energía y satura al router cuando
 *     vuelve con 20 nodos a la vez. Se espera 0,5 s, después 1, 2, 4… hasta max_backoff_ms, y
 *     la espera vuelve a 0,5 s cuando hay IP. La espera la cuenta un esp_timer: el manejador de
 *     eventos nunca se bloquea.
 *
 * LA CLAVE NO VA EN EL CÓDIGO
 *     El ejemplo la lee de net_config.h, que no se sube a git. En Nebula Edge la red llegaba
 *     por BLE (ver el bloque firmlab-ble-config).
 */
#ifndef FIRMLAB_WIFI_H
#define FIRMLAB_WIFI_H

#include <stdbool.h>
#include <stdint.h>
#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    const char *ssid;
    const char *password;
    uint32_t max_backoff_ms;   /* tope de la espera entre reintentos; 0 = 30000 */
} firmlab_wifi_config_t;

/* Arranca la estación y el primer intento. La NVS tiene que estar inicializada (el Wi-Fi
 * guarda su calibración ahí): ver el bloque firmlab-nvs-config. */
esp_err_t firmlab_wifi_start(const firmlab_wifi_config_t *config);

/* Espera hasta `timeout_ms` a tener IP. true si la hay. */
bool firmlab_wifi_wait_connected(uint32_t timeout_ms);
bool firmlab_wifi_connected(void);

/* Cuántas veces se cayó la conexión desde el arranque: para ver en el monitor qué pasa cuando
 * se apaga el router. */
uint32_t firmlab_wifi_disconnections(void);

void firmlab_wifi_stop(void);

#ifdef __cplusplus
}
#endif

#endif /* FIRMLAB_WIFI_H */
