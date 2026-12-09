/*
 * firmlab_tcp: mandar mensajes por TCP, cada uno con su largo delante.
 *
 * Bloque firmlab-tcp (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio (componente nebulaedge_tcp).
 *
 * TCP ES UN CHORRO DE BYTES, NO DE MENSAJES
 *     Dos send() de 50 bytes pueden llegar como un recv() de 100, o de 30 y 70. Para saber
 *     dónde termina cada mensaje, se antepone su largo en 2 bytes big-endian (orden de red):
 *         [largo alto][largo bajo][mensaje…]
 *     El receptor lee 2 bytes, después exactamente ese largo. Es el mismo marco que usaba
 *     Nebula Edge entre la ESP32 y la Pi.
 *
 * EL NOMBRE
 *     Las funciones llevan el prefijo firmlab_tcp_: lwIP ya exporta un tcp_connect() global y
 *     el enlace falla con "símbolo duplicado" (le pasó a Nebula Edge).
 */
#ifndef FIRMLAB_TCP_H
#define FIRMLAB_TCP_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    int sock;
    char host[16];
    uint16_t port;
} firmlab_tcp_t;

/* Conecta con un tope de `timeout_ms`. */
esp_err_t firmlab_tcp_connect(firmlab_tcp_t *tcp, const char *host_ip, uint16_t port, uint32_t timeout_ms);
/* Manda [largo][mensaje] entero (hasta 65535 bytes). ESP_FAIL si el enlace se cortó. */
esp_err_t firmlab_tcp_send_frame(firmlab_tcp_t *tcp, const void *data, size_t len);
/* Cierra y vuelve a conectar al mismo destino. */
esp_err_t firmlab_tcp_reconnect(firmlab_tcp_t *tcp, uint32_t timeout_ms);
void firmlab_tcp_close(firmlab_tcp_t *tcp);

#ifdef __cplusplus
}
#endif

#endif /* FIRMLAB_TCP_H */
