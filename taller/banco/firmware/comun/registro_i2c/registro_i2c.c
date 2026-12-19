/*
 * registro_i2c.c: el registro de transacciones I²C del banco (sesión con la placa, H.1).
 *
 * Para comparar un lab en la placa con el mismo lab en FirmLab, la placa tiene que dar el mismo
 * registro que el panel I²C de FirmLab (Etapa 18.6): por cada transacción, cuándo terminó, la
 * dirección, lectura o escritura, el registro, ACK o NACK y los bytes.
 *
 * CÓMO, SIN TOCAR EL LAB
 *     El enlazador cambia (--wrap) firmlab_i2c_sensor_bus() por __wrap_firmlab_i2c_sensor_bus():
 *     entrega el mismo sensor_bus_t, con read y write envueltos. i2c_master_probe() (el escaneo
 *     de SEN-01, que no pasa por sensor_bus_t) se envuelve igual. Basta con enlazar el componente.
 *
 * QUE NO ALTERE LOS TIEMPOS
 *     Una transacción solo se anota en un búfer en RAM (unos µs, que se miden: @I2C_COSTO). Una
 *     tarea del núcleo 1, de prioridad baja, lo vacía por la consola cada 200 ms; el lab corre en
 *     el núcleo 0. Si el búfer se llena, se cuentan las perdidas (@I2C_PERDIDAS).
 *
 * LÍNEAS (una por transacción, separadas de la salida del lab por el prefijo)
 *     @I2C,<t_us fin>,<duración us>,<0xDD>,<R|W>,<0xRR|->,<ACK|NACK>,<n bytes>,<bytes hex>
 *     Los bytes son los datos, sin el byte de registro; se anotan hasta 16 (n dice cuántos fueron).
 *     @I2C_INICIO,<t_us> la primera transacción; @I2C_COSTO,<n>,<suma us>,<máx us> en cada vaciado.
 *
 * Genérico: no sabe nada de la placa ni de los sensores.
 */
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include "driver/i2c_master.h"
#include "esp_timer.h"
#include "firmlab_i2c.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "sensor_bus.h"

#define CAPACIDAD 2048
#define BYTES_MAX 16
#define VACIAR_MS 200

typedef struct {
    int64_t fin_us;
    int32_t dur_us;
    uint16_t n;
    uint8_t dir;
    uint8_t lectura;
    int16_t reg; /* -1: sin registro (un sondeo) */
    uint8_t ack;
    uint8_t bytes[BYTES_MAX];
} entrada_t;

static entrada_t bufer[CAPACIDAD];
static volatile uint32_t cabeza, cola;
static volatile uint32_t perdidas;
static volatile uint32_t costo_n, costo_max_us;
static volatile uint64_t costo_suma_us;
static portMUX_TYPE candado = portMUX_INITIALIZER_UNLOCKED;
static bool iniciado;

static int (*leer_real)(void *, uint8_t, uint8_t, uint8_t *, size_t);
static int (*escribir_real)(void *, uint8_t, uint8_t, const uint8_t *, size_t);

static void vaciar(void *arg) {
    (void)arg;
    static entrada_t copia[64];
    for (;;) {
        vTaskDelay(pdMS_TO_TICKS(VACIAR_MS));
        for (;;) {
            uint32_t n = 0;
            taskENTER_CRITICAL(&candado);
            while (cola != cabeza && n < 64) {
                copia[n++] = bufer[cola % CAPACIDAD];
                cola++;
            }
            uint32_t perd = perdidas;
            perdidas = 0;
            uint32_t cn = costo_n, cmax = costo_max_us;
            uint64_t csum = costo_suma_us;
            taskEXIT_CRITICAL(&candado);
            for (uint32_t i = 0; i < n; i++) {
                const entrada_t *e = &copia[i];
                char reg[8], hex[3 * BYTES_MAX + 1];
                if (e->reg < 0) {
                    strcpy(reg, "-");
                } else {
                    snprintf(reg, sizeof reg, "0x%02X", e->reg);
                }
                int k = 0;
                uint16_t mostrados = e->n < BYTES_MAX ? e->n : BYTES_MAX;
                for (uint16_t j = 0; j < mostrados; j++) {
                    k += snprintf(hex + k, sizeof hex - k, j ? " %02X" : "%02X", e->bytes[j]);
                }
                hex[k] = 0;
                printf("@I2C,%lld,%ld,0x%02X,%c,%s,%s,%u,%s\n", (long long)e->fin_us, (long)e->dur_us, e->dir,
                       e->lectura ? 'R' : 'W', reg, e->ack ? "ACK" : "NACK", e->n, hex);
            }
            if (perd) {
                printf("@I2C_PERDIDAS,%lu\n", (unsigned long)perd);
            }
            if (n == 0) {
                if (cn) {
                    printf("@I2C_COSTO,%lu,%llu,%lu\n", (unsigned long)cn, (unsigned long long)csum, (unsigned long)cmax);
                }
                break;
            }
        }
        fflush(stdout);
    }
}

static void iniciar(int64_t t_us) {
    if (iniciado) {
        return;
    }
    iniciado = true;
    printf("@I2C_INICIO,%lld\n", (long long)t_us);
    xTaskCreatePinnedToCore(vaciar, "registro_i2c", 4096, NULL, 1, NULL, 1);
}

/* Anota una transacción y suma lo que costó anotarla. */
static void anotar(int64_t inicio_us, int64_t fin_us, uint8_t dir, bool lectura, int reg, bool ack, const uint8_t *datos, size_t n) {
    iniciar(inicio_us);
    entrada_t e = {
        .fin_us = fin_us, .dur_us = (int32_t)(fin_us - inicio_us), .n = (uint16_t)n, .dir = dir,
        .lectura = lectura, .reg = (int16_t)reg, .ack = ack,
    };
    if (datos != NULL) {
        memcpy(e.bytes, datos, n < BYTES_MAX ? n : BYTES_MAX);
    }
    taskENTER_CRITICAL(&candado);
    if (cabeza - cola < CAPACIDAD) {
        bufer[cabeza % CAPACIDAD] = e;
        cabeza++;
    } else {
        perdidas++;
    }
    taskEXIT_CRITICAL(&candado);
    uint32_t costo = (uint32_t)(esp_timer_get_time() - fin_us);
    taskENTER_CRITICAL(&candado);
    costo_n++;
    costo_suma_us += costo;
    if (costo > costo_max_us) {
        costo_max_us = costo;
    }
    taskEXIT_CRITICAL(&candado);
}

static int leer(void *ctx, uint8_t addr, uint8_t reg, uint8_t *data, size_t len) {
    int64_t t0 = esp_timer_get_time();
    int r = leer_real(ctx, addr, reg, data, len);
    int64_t t1 = esp_timer_get_time();
    anotar(t0, t1, addr, true, reg, r == SENSOR_OK, r == SENSOR_OK ? data : NULL, r == SENSOR_OK ? len : 0);
    return r;
}

static int escribir(void *ctx, uint8_t addr, uint8_t reg, const uint8_t *data, size_t len) {
    int64_t t0 = esp_timer_get_time();
    int r = escribir_real(ctx, addr, reg, data, len);
    int64_t t1 = esp_timer_get_time();
    anotar(t0, t1, addr, false, reg, r == SENSOR_OK, data, len);
    return r;
}

void __real_firmlab_i2c_sensor_bus(firmlab_i2c_t *i2c, sensor_bus_t *out);

void __wrap_firmlab_i2c_sensor_bus(firmlab_i2c_t *i2c, sensor_bus_t *out) {
    __real_firmlab_i2c_sensor_bus(i2c, out);
    leer_real = out->read;
    escribir_real = out->write;
    out->read = leer;
    out->write = escribir;
}

esp_err_t __real_i2c_master_probe(i2c_master_bus_handle_t bus, uint16_t address, int xfer_timeout_ms);

esp_err_t __wrap_i2c_master_probe(i2c_master_bus_handle_t bus, uint16_t address, int xfer_timeout_ms) {
    int64_t t0 = esp_timer_get_time();
    esp_err_t r = __real_i2c_master_probe(bus, address, xfer_timeout_ms);
    int64_t t1 = esp_timer_get_time();
    anotar(t0, t1, (uint8_t)address, false, -1, r == ESP_OK, NULL, 0);
    return r;
}
