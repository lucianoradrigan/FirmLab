/* Ejemplo mínimo del bloque telemetry-proto: codifica una medición y la muestra en hexadecimal,
 * con su tamaño. Compáralo con el mismo dato en JSON. */
#include <stdio.h>
#include <string.h>
#include "telemetry_pb.h"

void app_main(void) {
    telemetry_t t = {.seq = 1, .temperature_c = 21.5f, .humidity_pct = 45.0f, .pressure_hpa = 1013.2f, .acc_z_g = 1.0f};
    strcpy(t.node, "nodo-1");
    uint8_t buf[96];
    size_t n = telemetry_encode(&t, buf, sizeof buf);
    printf("protobuf: %u bytes:", (unsigned)n);
    for (size_t i = 0; i < n; i++) printf(" %02x", buf[i]);
    char json[160];
    int j = snprintf(json, sizeof json, "{\"node\":\"%s\",\"seq\":%lu,\"temperature_c\":%.2f,\"humidity_pct\":%.2f,\"pressure_hpa\":%.2f,\"acc_z_g\":%.2f}",
                     t.node, (unsigned long)t.seq, t.temperature_c, t.humidity_pct, t.pressure_hpa, t.acc_z_g);
    printf("\nJSON: %d bytes: %s\n", j, json);
}
