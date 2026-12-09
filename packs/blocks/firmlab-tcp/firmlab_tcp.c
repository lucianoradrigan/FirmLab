/*
 * firmlab_tcp.c: ver firmlab_tcp.h. Bloque firmlab-tcp (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio.
 */
#include <string.h>
#include "firmlab_tcp.h"
#include "esp_log.h"
#include "lwip/sockets.h"

static const char *TAG = "firmlab_tcp";

esp_err_t firmlab_tcp_connect(firmlab_tcp_t *tcp, const char *host_ip, uint16_t port, uint32_t timeout_ms) {
    strncpy(tcp->host, host_ip, sizeof tcp->host - 1);
    tcp->host[sizeof tcp->host - 1] = '\0';
    tcp->port = port;
    struct sockaddr_in dest = {0};
    dest.sin_family = AF_INET;
    dest.sin_port = htons(port);
    if (inet_pton(AF_INET, host_ip, &dest.sin_addr) != 1) return ESP_ERR_INVALID_ARG;
    tcp->sock = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (tcp->sock < 0) return ESP_FAIL;

    /* connect() con tope: el socket no bloqueante vuelve enseguida y select() espera. */
    int flags = fcntl(tcp->sock, F_GETFL, 0);
    fcntl(tcp->sock, F_SETFL, flags | O_NONBLOCK);
    int r = connect(tcp->sock, (struct sockaddr *)&dest, sizeof dest);
    if (r < 0 && errno == EINPROGRESS) {
        fd_set writable;
        FD_ZERO(&writable);
        FD_SET(tcp->sock, &writable);
        struct timeval tv = {.tv_sec = timeout_ms / 1000, .tv_usec = (timeout_ms % 1000) * 1000};
        r = select(tcp->sock + 1, NULL, &writable, NULL, &tv) == 1 ? 0 : -1;
        if (r == 0) {
            int so_error = 0;
            socklen_t l = sizeof so_error;
            getsockopt(tcp->sock, SOL_SOCKET, SO_ERROR, &so_error, &l);
            r = so_error == 0 ? 0 : -1;
        }
    }
    fcntl(tcp->sock, F_SETFL, flags);
    if (r != 0) {
        ESP_LOGW(TAG, "no conectó con %s:%u", host_ip, port);
        firmlab_tcp_close(tcp);
        return ESP_ERR_TIMEOUT;
    }
    /* Sin Nagle: los mensajes chicos salen enseguida en vez de esperar a juntarse. */
    int one = 1;
    setsockopt(tcp->sock, IPPROTO_TCP, TCP_NODELAY, &one, sizeof one);
    return ESP_OK;
}

/* send() puede mandar menos de lo pedido: se repite hasta que salga todo. */
static int send_all(int sock, const uint8_t *data, size_t len) {
    while (len > 0) {
        int n = send(sock, data, len, 0);
        if (n <= 0) return -1;
        data += n;
        len -= (size_t)n;
    }
    return 0;
}

esp_err_t firmlab_tcp_send_frame(firmlab_tcp_t *tcp, const void *data, size_t len) {
    if (tcp->sock < 0) return ESP_ERR_INVALID_STATE;
    if (len > 0xFFFF) return ESP_ERR_INVALID_SIZE;
    const uint8_t header[2] = {(uint8_t)(len >> 8), (uint8_t)(len & 0xFF)};
    if (send_all(tcp->sock, header, 2) != 0 || send_all(tcp->sock, data, len) != 0) {
        ESP_LOGW(TAG, "enlace cortado: errno %d", errno);
        return ESP_FAIL;
    }
    return ESP_OK;
}

esp_err_t firmlab_tcp_reconnect(firmlab_tcp_t *tcp, uint32_t timeout_ms) {
    char host[sizeof tcp->host];
    memcpy(host, tcp->host, sizeof host);
    firmlab_tcp_close(tcp);
    return firmlab_tcp_connect(tcp, host, tcp->port, timeout_ms);
}

void firmlab_tcp_close(firmlab_tcp_t *tcp) {
    if (tcp->sock >= 0) {
        shutdown(tcp->sock, SHUT_RDWR);
        close(tcp->sock);
        tcp->sock = -1;
    }
}
