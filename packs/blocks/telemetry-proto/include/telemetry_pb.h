/*
 * telemetry_pb.h: codificar y decodificar los mensajes de telemetry.proto, a mano.
 *
 * Bloque telemetry-proto (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio.
 *
 * CÓMO ES PROTOBUF POR DENTRO
 *     Cada campo es una clave seguida de su valor. La clave es (número_de_campo << 3) | tipo:
 *         0 varint      enteros: 7 bits por byte, el bit alto dice "sigue otro byte"
 *         1 64 bits     fixed64, double: 8 bytes little-endian
 *         2 largo       string, bytes, mensajes: un varint con el largo y los bytes
 *         5 32 bits     fixed32, float: 4 bytes little-endian
 *     Un uint32 de valor 5 ocupa 1 byte; uno de 300, 2 bytes (varint). Un float, siempre 4.
 *     JSON escribe el nombre de cada campo en cada mensaje; protobuf, solo su número. En el
 *     banco de Nebula Edge, su mensaje ambiental medía 51,6 bytes en protobuf y 168,4 en el
 *     JSON más compacto (mediciones/tamanos).
 *
 * C portable: sin ESP-IDF, compila igual en el computador (test/test_telemetry_pb.c).
 */
#ifndef TELEMETRY_PB_H
#define TELEMETRY_PB_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/* El byte de tipo que va delante de cada mensaje (enum PacketType). */
#define PACKET_TYPE_TELEMETRY  1
#define PACKET_TYPE_CONFIG_ACK 3
#define PACKET_TYPE_CONFIG     8

typedef struct {
    char node[24];
    uint32_t seq;
    float temperature_c;
    float humidity_pct;
    float pressure_hpa;
    float acc_x_g, acc_y_g, acc_z_g;
    uint32_t config_version;
    uint64_t time_sent_us;
} telemetry_t;

typedef struct {
    uint32_t version;
    uint32_t protocol;
    uint32_t send_interval_ms;
    uint32_t sleep_s;
    uint32_t window;
    char topic[48];
} telemetry_config_t;

typedef struct {
    char node[24];
    uint32_t version;
    bool applied;
} telemetry_config_ack_t;

/* Codifican [tipo][protobuf] en `buf` y devuelven el largo, o 0 si no cabe. */
size_t telemetry_encode(const telemetry_t *msg, uint8_t *buf, size_t cap);
size_t telemetry_config_ack_encode(const telemetry_config_ack_t *msg, uint8_t *buf, size_t cap);
size_t telemetry_config_encode(const telemetry_config_t *msg, uint8_t *buf, size_t cap);

/* Decodifica un paquete [PACKET_TYPE_CONFIG][protobuf]. true si es una Config válida. Los
 * campos desconocidos se saltan: así un nodo viejo entiende una Config de un servidor nuevo. */
bool telemetry_config_decode(const uint8_t *buf, size_t len, telemetry_config_t *out);

/* Reescribe time_sent_us en un paquete ya codificado (los últimos 8 bytes). */
void telemetry_stamp_time(uint8_t *buf, size_t len, uint64_t time_sent_us);

#ifdef __cplusplus
}
#endif

#endif /* TELEMETRY_PB_H */
