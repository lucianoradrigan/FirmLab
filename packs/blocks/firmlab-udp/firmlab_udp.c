/*
 * firmlab_udp.c: ver firmlab_udp.h. Bloque firmlab-udp (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio.
 */
#include <string.h>
#include "firmlab_udp.h"
#include "esp_log.h"
#include "lwip/sockets.h"

static const char *TAG = "firmlab_udp";
_Static_assert(sizeof(struct sockaddr_in) <= sizeof(((firmlab_udp_t *)0)->addr), "addr muy chico");

esp_err_t firmlab_udp_open(firmlab_udp_t *udp, const char *host_ip, uint16_t port) {
    struct sockaddr_in dest = {0};
    dest.sin_family = AF_INET;
    dest.sin_port = htons(port);   /* los números van en orden de red: big-endian */
    if (inet_pton(AF_INET, host_ip, &dest.sin_addr) != 1) return ESP_ERR_INVALID_ARG;
    memcpy(udp->addr, &dest, sizeof dest);
    udp->sock = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    if (udp->sock < 0) {
        ESP_LOGE(TAG, "socket(): errno %d", errno);
        return ESP_FAIL;
    }
    return ESP_OK;
}

esp_err_t firmlab_udp_send(firmlab_udp_t *udp, const void *data, size_t len) {
    if (udp->sock < 0) return ESP_ERR_INVALID_STATE;
    int n = sendto(udp->sock, data, len, 0, (const struct sockaddr *)udp->addr, sizeof(struct sockaddr_in));
    if (n < 0) {
        ESP_LOGW(TAG, "sendto(): errno %d", errno);
        return ESP_FAIL;
    }
    return ESP_OK;
}

void firmlab_udp_close(firmlab_udp_t *udp) {
    if (udp->sock >= 0) {
        close(udp->sock);
        udp->sock = -1;
    }
}
