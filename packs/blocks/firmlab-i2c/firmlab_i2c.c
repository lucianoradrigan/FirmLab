/*
 * firmlab_i2c.c: ver firmlab_i2c.h. Bloque firmlab-i2c (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio.
 */
#include <string.h>
#include "firmlab_i2c.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "esp_log.h"

static const char *TAG = "firmlab_i2c";

/* Cuánto esperar una transacción antes de darla por perdida. Un sensor sano responde en
 * microsegundos; 100 ms solo se alcanzan con el bus colgado (SDA tomada por alguien). */
#define XFER_TIMEOUT_MS 100
#define PROBE_TIMEOUT_MS 20

esp_err_t firmlab_i2c_init(firmlab_i2c_t *i2c, const firmlab_i2c_config_t *config) {
    if (i2c == NULL || config == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    memset(i2c, 0, sizeof(*i2c));
    i2c->freq_hz = config->freq_hz ? config->freq_hz : 100000;

    i2c_master_bus_config_t bus_config = {
        .i2c_port = config->port,
        .sda_io_num = config->sda_io,
        .scl_io_num = config->scl_io,
        .clk_source = I2C_CLK_SRC_DEFAULT,
        /* Ignora pulsos de menos de 7 ciclos del reloj del periférico: ruido, no datos. */
        .glitch_ignore_cnt = 7,
        .flags.enable_internal_pullup = config->internal_pullups,
    };
    esp_err_t err = i2c_new_master_bus(&bus_config, &i2c->bus);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "no se pudo crear el bus (SCL %d, SDA %d): %s", config->scl_io, config->sda_io,
                 esp_err_to_name(err));
    }
    return err;
}

esp_err_t firmlab_i2c_deinit(firmlab_i2c_t *i2c) {
    if (i2c == NULL || i2c->bus == NULL) {
        return ESP_OK;
    }
    /* Orden: primero los dispositivos, después el bus. Borrar el bus invalida sus handles. */
    for (int i = 0; i < i2c->n_devices; i++) {
        i2c_master_bus_rm_device(i2c->devices[i].dev);
    }
    i2c->n_devices = 0;
    esp_err_t err = i2c_del_master_bus(i2c->bus);
    i2c->bus = NULL;
    return err;
}

int firmlab_i2c_scan(firmlab_i2c_t *i2c, uint8_t *found, int max) {
    int n = 0;
    for (uint8_t addr = 0x08; addr < 0x78; addr++) {
        if (i2c_master_probe(i2c->bus, addr, PROBE_TIMEOUT_MS) == ESP_OK) {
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

/* El handle de ESP-IDF de un dispositivo: lo agrega al bus la primera vez que se le habla.
 * `*nuevo` dice si se agregó ahora: si esa primera transacción falla, forget() lo saca (Etapa 21.5:
 * en la placa, leer 10 direcciones que no responden llenaba la tabla de 8 y dejaba sin lugar a los
 * sensores de verdad). Con la tabla llena, SENSOR_ERR_FULL, distinto de un sensor que no responde. */
static int device_for(firmlab_i2c_t *i2c, uint8_t addr, i2c_master_dev_handle_t *out, bool *nuevo) {
    *nuevo = false;
    for (int i = 0; i < i2c->n_devices; i++) {
        if (i2c->devices[i].addr == addr) {
            *out = i2c->devices[i].dev;
            return SENSOR_OK;
        }
    }
    if (i2c->n_devices == FIRMLAB_I2C_MAX_DEVICES) {
        ESP_LOGE(TAG, "0x%02X: ya hay %d dispositivos, sube FIRMLAB_I2C_MAX_DEVICES", addr, FIRMLAB_I2C_MAX_DEVICES);
        return SENSOR_ERR_FULL;
    }
    i2c_device_config_t dev_config = {
        .dev_addr_length = I2C_ADDR_BIT_LEN_7,
        .device_address = addr,
        .scl_speed_hz = i2c->freq_hz,
    };
    i2c_master_dev_handle_t dev = NULL;
    if (i2c_master_bus_add_device(i2c->bus, &dev_config, &dev) != ESP_OK) {
        return SENSOR_ERR_BUS;
    }
    i2c->devices[i2c->n_devices].addr = addr;
    i2c->devices[i2c->n_devices].dev = dev;
    i2c->n_devices++;
    *out = dev;
    *nuevo = true;
    return SENSOR_OK;
}

/* Saca de la tabla (y del driver) un dispositivo que se agregó y no respondió. */
static void forget(firmlab_i2c_t *i2c, uint8_t addr) {
    for (int i = 0; i < i2c->n_devices; i++) {
        if (i2c->devices[i].addr == addr) {
            i2c_master_bus_rm_device(i2c->devices[i].dev);
            i2c->devices[i] = i2c->devices[i2c->n_devices - 1];
            i2c->n_devices--;
            return;
        }
    }
}

static int bus_read(void *ctx, uint8_t addr, uint8_t reg, uint8_t *data, size_t len) {
    firmlab_i2c_t *i2c = (firmlab_i2c_t *)ctx;
    i2c_master_dev_handle_t dev = NULL;
    bool nuevo = false;
    int st = device_for(i2c, addr, &dev, &nuevo);
    if (st != SENSOR_OK) {
        return st;
    }
    /* Una sola transacción con START repetido: escribir el registro y leer sin soltar el bus.
     * Así ninguna otra tarea se cuela entre las dos mitades. */
    esp_err_t err = i2c_master_transmit_receive(dev, &reg, 1, data, len, XFER_TIMEOUT_MS);
    if (err != ESP_OK && nuevo) {
        forget(i2c, addr);
    }
    return err == ESP_OK ? SENSOR_OK : SENSOR_ERR_BUS;
}

static int bus_write(void *ctx, uint8_t addr, uint8_t reg, const uint8_t *data, size_t len) {
    firmlab_i2c_t *i2c = (firmlab_i2c_t *)ctx;
    i2c_master_dev_handle_t dev = NULL;
    bool nuevo = false;
    int st = device_for(i2c, addr, &dev, &nuevo);
    if (st != SENSOR_OK) {
        return st;
    }
    /* El registro y los datos van en el mismo mensaje: dos buffers, una transacción. */
    i2c_master_transmit_multi_buffer_info_t parts[2] = {
        {.write_buffer = &reg, .buffer_size = 1},
        {.write_buffer = (uint8_t *)data, .buffer_size = len},
    };
    esp_err_t err = i2c_master_multi_buffer_transmit(dev, parts, 2, XFER_TIMEOUT_MS);
    if (err != ESP_OK && nuevo) {
        forget(i2c, addr);
    }
    return err == ESP_OK ? SENSOR_OK : SENSOR_ERR_BUS;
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
