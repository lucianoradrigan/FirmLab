/* Prueba en el computador del códec escrito a mano: los bytes tienen que ser los de
 * test/golden.txt (que también usa el bloque Python telemetry-codec). La corre
 * tools/blocks/host-tests.sh: gcc test/test_telemetry_pb.c telemetry_pb.c -Iinclude. */
#include <assert.h>
#include <stdio.h>
#include <string.h>
#include "telemetry_pb.h"

static const char *golden(const char *name) {
    static char line[512];
    FILE *f = fopen("test/golden.txt", "r");
    assert(f != NULL);
    while (fgets(line, sizeof line, f)) {
        size_t n = strlen(name);
        if (strncmp(line, name, n) == 0 && line[n] == ' ') {
            fclose(f);
            line[strcspn(line, "\n")] = '\0';
            return line + n + 1;
        }
    }
    fclose(f);
    assert(!"vector no encontrado");
    return NULL;
}

static void check(const char *name, const uint8_t *buf, size_t len) {
    char hex[512] = {0};
    for (size_t i = 0; i < len; i++) sprintf(hex + 2 * i, "%02x", buf[i]);
    if (strcmp(hex, golden(name)) != 0) {
        printf("%s\n  esperado %s\n  obtenido %s\n", name, golden(name), hex);
        assert(0);
    }
}

int main(void) {
    uint8_t buf[128];
    telemetry_t t = {.seq = 300, .temperature_c = 21.5f, .humidity_pct = 45.25f, .pressure_hpa = 1013.25f,
                     .acc_x_g = 0.0f, .acc_y_g = -0.5f, .acc_z_g = 1.0f, .config_version = 7,
                     .time_sent_us = 1767225600123456ULL};
    strcpy(t.node, "nodo-1");
    size_t n = telemetry_encode(&t, buf, sizeof buf);
    check("telemetry", buf, n);
    /* Estampar la hora reescribe solo los últimos 8 bytes. */
    t.time_sent_us = 42;
    uint8_t buf2[128];
    size_t n2 = telemetry_encode(&t, buf2, sizeof buf2);
    telemetry_stamp_time(buf2, n2, 1767225600123456ULL);
    assert(n2 == n && memcmp(buf, buf2, n) == 0);
    /* Sin espacio: 0, nunca un mensaje cortado. */
    assert(telemetry_encode(&t, buf2, 10) == 0);

    telemetry_config_ack_t ack = {.version = 7, .applied = true};
    strcpy(ack.node, "nodo-1");
    check("config_ack", buf, telemetry_config_ack_encode(&ack, buf, sizeof buf));

    telemetry_config_t c = {.version = 7, .protocol = 1, .send_interval_ms = 1000, .sleep_s = 30, .window = 10};
    strcpy(c.topic, "firmlab/nodo-1/telemetria");
    n = telemetry_config_encode(&c, buf, sizeof buf);
    check("config", buf, n);
    telemetry_config_t back;
    assert(telemetry_config_decode(buf, n, &back));
    assert(back.version == 7 && back.protocol == 1 && back.send_interval_ms == 1000 && back.sleep_s == 30 &&
           back.window == 10 && strcmp(back.topic, c.topic) == 0);
    /* Un campo desconocido (99, varint) en medio se salta. */
    uint8_t ext[160];
    memcpy(ext, buf, 3);
    const uint8_t unknown[] = {0x98, 0x06, 0x05};   /* clave 99<<3|0, valor 5 */
    memcpy(ext + 3, unknown, 3);
    memcpy(ext + 6, buf + 3, n - 3);
    assert(telemetry_config_decode(ext, n + 3, &back) && back.window == 10);
    /* Truncado o de otro tipo: rechazado. */
    assert(!telemetry_config_decode(buf, n - 3, &back));
    buf[0] = PACKET_TYPE_TELEMETRY;
    assert(!telemetry_config_decode(buf, n, &back));
    puts("telemetry-proto: códec ok");
    return 0;
}
