/*
 * firmlab_ble_config: un servidor GATT por BLE para recibir la configuración del nodo.
 *
 * Bloque firmlab-ble-config (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio (componente nebulaedge_ble). Nebula Edge usaba
 * Bluedroid; este bloque usa NimBLE, el stack que trae la toolchain de FirmLab: más chico y con
 * la misma idea.
 *
 * GATT EN UNA FRASE
 *     El nodo (servidor, "periférico") publica un servicio con características: casillas con un
 *     UUID que el cliente (la Pi con bleak, o el teléfono) puede leer, escribir o pedir que le
 *     avisen cuando cambian (notify). Aquí hay dos:
 *         CONFIG  (escritura)        la Pi escribe un paquete [PACKET_TYPE_CONFIG][protobuf]
 *         ACK     (lectura, notify)  el nodo contesta [PACKET_TYPE_CONFIG_ACK][protobuf]
 *     Los UUID de 128 bits son propios de FirmLab (generados al azar): los de 16 bits están
 *     reservados para servicios estándar del Bluetooth SIG.
 *
 * EL LÍMITE DE 20 BYTES
 *     Sin negociar el MTU, una escritura lleva a lo más 20 bytes (MTU 23 - 3 de cabecera). Una
 *     Config de 30–60 bytes necesita que el cliente pida un MTU mayor (bleak lo hace solo en
 *     Linux) o una escritura larga ("write long"); NimBLE arma las dos.
 */
#ifndef FIRMLAB_BLE_CONFIG_H
#define FIRMLAB_BLE_CONFIG_H

#include <stddef.h>
#include <stdint.h>
#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

/* UUID del servicio y sus características, en texto (lo que usa bleak en la Pi). */
#define FIRMLAB_BLE_SERVICE_UUID "6f3e0001-8c2b-4b7e-9a51-3d2f6c1b7a90"
#define FIRMLAB_BLE_CONFIG_UUID  "6f3e0002-8c2b-4b7e-9a51-3d2f6c1b7a90"
#define FIRMLAB_BLE_ACK_UUID     "6f3e0003-8c2b-4b7e-9a51-3d2f6c1b7a90"

/* Se llama desde la tarea de NimBLE con lo que escribió el cliente: hay que ser breve
 * (copiar y avisar a otra tarea). */
typedef void (*firmlab_ble_config_handler_t)(const uint8_t *data, size_t len, void *ctx);

esp_err_t firmlab_ble_config_start(const char *device_name, firmlab_ble_config_handler_t handler, void *ctx);
/* Deja `data` como valor de ACK y lo notifica al cliente conectado (si lo hay). */
esp_err_t firmlab_ble_config_ack(const uint8_t *data, size_t len);
void firmlab_ble_config_stop(void);

#ifdef __cplusplus
}
#endif

#endif /* FIRMLAB_BLE_CONFIG_H */
