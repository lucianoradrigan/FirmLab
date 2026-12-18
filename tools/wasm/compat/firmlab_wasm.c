/*
 * firmlab_wasm.c: la capa de compatibilidad de FirmLab para correr los bloques de sensores de la
 * ESP32 en el navegador (Etapa 17.5). Reemplaza a firmlab_i2c.c: el mismo firmlab_i2c.h, pero cada
 * transacción I²C va a la página (los modelos de registros de sim-core) y cada espera avanza un
 * reloj simulado. No se emula la ESP32: corren el driver y el código del alumno, compilados con
 * wasi-sdk. printf sale por WASI (fd_write) a la consola del lab.
 */
#include <math.h>
#include <stdio.h>
#include <string.h>
#include "esp_err.h"
#include "esp_log.h"
#include "esp_rom_sys.h"
#include "esp_timer.h"
#include "firmlab_i2c.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#define FIRMLAB_IMPORT(name) __attribute__((import_module("firmlab"), import_name(name)))

/* Una transacción combinada: escribe `wlen` bytes y, si `rlen` > 0, lee con START repetido.
 * 0 = el dispositivo respondió; -1 = nadie respondió en esa dirección (NACK). */
FIRMLAB_IMPORT("i2c") int32_t firmlab_host_i2c(uint32_t addr, const uint8_t *w, uint32_t wlen, uint8_t *r, uint32_t rlen);
/* Espera `ms` del reloj simulado (la página suspende el programa y atiende sus mensajes). */
FIRMLAB_IMPORT("delay") void firmlab_host_delay(uint32_t ms);
/* Milisegundos del reloj simulado desde el arranque (con fracción: el reloj cuenta µs). */
FIRMLAB_IMPORT("now_ms") double firmlab_host_now_ms(void);
/* Etapa 18.5: una espera activa de `us` µs del reloj simulado, sin suspender el programa. */
FIRMLAB_IMPORT("delay_us") void firmlab_host_delay_us(uint32_t us);
/* Etapa 18.5: la velocidad del bus I²C que configuró el programa (cada transacción cuesta su tiempo). */
FIRMLAB_IMPORT("i2c_speed") void firmlab_host_i2c_speed(uint32_t hz);

void app_main(void);

static const char *TAG = "firmlab_i2c";

/* ---- FreeRTOS y ESP-IDF mínimos ---- */

/* Etapa 21.5: como el de FreeRTOS, vTaskDelay(n) termina en el n-ésimo cambio de tick, contado
 * desde el arranque; dura entre n−1 y n ticks según la fase. En la placa, vTaskDelay(1) duró de 1,9
 * a 8,1 ms con el tick de 10 ms; antes, aquí duraba siempre 10 ms. La fracción de ms va primero,
 * como espera activa (el reloj avanza igual), y el resto suspende el programa. */
void vTaskDelay(TickType_t ticks) {
    fflush(stdout);
    if (ticks == 0) {
        firmlab_host_delay(0);
        return;
    }
    const double tick_ms = 1000.0 / configTICK_RATE_HZ;
    const double now = firmlab_host_now_ms();
    double wait = (floor(now / tick_ms + 1e-9) + (double)ticks) * tick_ms - now;
    if (wait < 0) {
        wait = 0;
    }
    uint32_t whole = (uint32_t)wait;
    uint32_t frac_us = (uint32_t)lround((wait - whole) * 1000.0);
    if (frac_us >= 1000) {
        whole++;
        frac_us -= 1000;
    }
    if (frac_us > 0) {
        firmlab_host_delay_us(frac_us);
    }
    firmlab_host_delay(whole);
}

TickType_t xTaskGetTickCount(void) {
    return pdMS_TO_TICKS((uint64_t)firmlab_host_now_ms());
}

uint32_t esp_log_timestamp(void) {
    return (uint32_t)firmlab_host_now_ms();
}

int64_t esp_timer_get_time(void) {
    return (int64_t)(firmlab_host_now_ms() * 1000.0);
}

void esp_rom_delay_us(uint32_t us) {
    firmlab_host_delay_us(us);
}

const char *esp_err_to_name(esp_err_t code) {
    switch (code) {
    case ESP_OK: return "ESP_OK";
    case ESP_FAIL: return "ESP_FAIL";
    case ESP_ERR_NO_MEM: return "ESP_ERR_NO_MEM";
    case ESP_ERR_INVALID_ARG: return "ESP_ERR_INVALID_ARG";
    case ESP_ERR_INVALID_STATE: return "ESP_ERR_INVALID_STATE";
    case ESP_ERR_INVALID_SIZE: return "ESP_ERR_INVALID_SIZE";
    case ESP_ERR_NOT_FOUND: return "ESP_ERR_NOT_FOUND";
    case ESP_ERR_NOT_SUPPORTED: return "ESP_ERR_NOT_SUPPORTED";
    case ESP_ERR_TIMEOUT: return "ESP_ERR_TIMEOUT";
    default: return "ERROR";
    }
}

void firmlab_wasm_abort(const char *what, esp_err_t code, const char *file, int line) {
    printf("ESP_ERROR_CHECK failed: esp_err_t 0x%x (%s) at %s:%d\nexpression: %s\n", (unsigned)code,
           esp_err_to_name(code), file, line, what);
    fflush(stdout);
    __builtin_trap();
}

/* ---- firmlab_i2c.h sobre la página ---- */

esp_err_t firmlab_i2c_init(firmlab_i2c_t *i2c, const firmlab_i2c_config_t *config) {
    if (i2c == NULL || config == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    memset(i2c, 0, sizeof(*i2c));
    i2c->freq_hz = config->freq_hz ? config->freq_hz : 100000;
    firmlab_host_i2c_speed(i2c->freq_hz);
    return ESP_OK;
}

esp_err_t firmlab_i2c_deinit(firmlab_i2c_t *i2c) {
    (void)i2c;
    return ESP_OK;
}

int firmlab_i2c_scan(firmlab_i2c_t *i2c, uint8_t *found, int max) {
    (void)i2c;
    int n = 0;
    for (uint8_t addr = 0x08; addr < 0x78; addr++) {
        if (firmlab_host_i2c(addr, NULL, 0, NULL, 0) == 0) {
            ESP_LOGI(TAG, "0x%02X responde", addr);
            if (found != NULL && n < max) {
                found[n] = addr;
            }
            n++;
        }
    }
    ESP_LOGI(TAG, "%d dispositivo(s) en el bus", n);
    return n;
}

static int bus_read(void *ctx, uint8_t addr, uint8_t reg, uint8_t *data, size_t len) {
    (void)ctx;
    return firmlab_host_i2c(addr, &reg, 1, data, (uint32_t)len) == 0 ? SENSOR_OK : SENSOR_ERR_BUS;
}

static int bus_write(void *ctx, uint8_t addr, uint8_t reg, const uint8_t *data, size_t len) {
    (void)ctx;
    /* El registro y los datos en un solo mensaje, como i2c_master_multi_buffer_transmit. */
    static uint8_t buffer[1 + 8192];
    if (len + 1 > sizeof(buffer)) {
        return SENSOR_ERR_ARG;
    }
    buffer[0] = reg;
    if (len > 0) {
        memcpy(buffer + 1, data, len);
    }
    return firmlab_host_i2c(addr, buffer, (uint32_t)(len + 1), NULL, 0) == 0 ? SENSOR_OK : SENSOR_ERR_BUS;
}

static void bus_delay(void *ctx, uint32_t ms) {
    (void)ctx;
    vTaskDelay(firmlab_i2c_delay_ticks(ms));
}

void firmlab_i2c_sensor_bus(firmlab_i2c_t *i2c, sensor_bus_t *out) {
    out->read = bus_read;
    out->write = bus_write;
    out->delay_ms = bus_delay;
    out->ctx = i2c;
    out->max_write = 0;
}

/* ESP-IDF llama a app_main desde su tarea principal; aquí, desde el _start de WASI. */
int main(void) {
    app_main();
    fflush(stdout);
    return 0;
}
