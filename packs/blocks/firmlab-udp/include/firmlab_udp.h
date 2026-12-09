/*
 * firmlab_udp: mandar datagramas UDP a un servidor (la Pi).
 *
 * Bloque firmlab-udp (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio (componente nebulaedge_udp).
 *
 * UDP NO CONFIRMA
 *     sendto() devuelve éxito cuando el datagrama salió de la ESP32, no cuando llegó. Si se
 *     pierde en el aire, nadie lo reenvía. En el banco de Nebula Edge (7 placas, AP en la Pi,
 *     1 paquete/s) se perdió entre el 0,21 % y el 0,30 % de los datagramas; por TCP y MQTT, el
 *     0 % (mediciones/perdidas, pruebas piloto del 4 y 5 de noviembre de 2026). Por eso cada
 *     mensaje lleva un número de secuencia: el receptor cuenta los huecos.
 *
 * Y A CAMBIO
 *     No hay conexión que abrir ni mantener: un datagrama sale en cuanto hay IP, y un nodo que
 *     despierta del deep sleep puede mandar y volver a dormir sin esperar un handshake.
 */
#ifndef FIRMLAB_UDP_H
#define FIRMLAB_UDP_H

#include <stddef.h>
#include <stdint.h>
#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    int sock;
    uint8_t addr[16];   /* struct sockaddr_in, sin exponer los headers de lwIP */
} firmlab_udp_t;

esp_err_t firmlab_udp_open(firmlab_udp_t *udp, const char *host_ip, uint16_t port);
/* ESP_OK si el datagrama salió (no si llegó). */
esp_err_t firmlab_udp_send(firmlab_udp_t *udp, const void *data, size_t len);
void firmlab_udp_close(firmlab_udp_t *udp);

#ifdef __cplusplus
}
#endif

#endif /* FIRMLAB_UDP_H */
