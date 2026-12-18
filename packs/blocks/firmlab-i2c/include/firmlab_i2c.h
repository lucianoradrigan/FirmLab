/*
 * firmlab_i2c: el bus I²C de los sensores, con los pines que entrega la aplicación.
 *
 * Bloque firmlab-i2c (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio (componentes nebulaedge_i2c y
 * nebulaedge_busscan).
 *
 * SIN PINES FIJOS
 *     Este bloque no sabe en qué placa corre. La aplicación le pasa SCL, SDA y la velocidad en
 *     firmlab_i2c_config_t, normalmente desde un único archivo board_pins.h. Así, copiar esta
 *     carpeta a otro proyecto no arrastra ninguna placa.
 *
 * TRES COSAS
 *     1. firmlab_i2c_init(): crea el bus maestro (driver i2c_master de ESP-IDF 5.x).
 *     2. firmlab_i2c_scan(): pregunta en las 112 direcciones válidas quién responde.
 *     3. firmlab_i2c_sensor_bus(): entrega el bus como sensor_bus_t, que es lo que piden los
 *        drivers portables (bme688, bmi270, bmm350, fxl6408).
 */
#ifndef FIRMLAB_I2C_H
#define FIRMLAB_I2C_H

#include <stdbool.h>
#include <stdint.h>
#include "driver/i2c_master.h"
#include "esp_err.h"
#include "freertos/FreeRTOS.h"
#include "sensor_bus.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    int port;               /* periférico I²C: 0 o 1 en la ESP32-S3 */
    int scl_io;             /* GPIO del reloj */
    int sda_io;             /* GPIO de datos */
    uint32_t freq_hz;       /* 100000 (estándar) o 400000 (rápido) */
    /* Los pull-ups internos (~45 kΩ) son débiles: sirven para un sensor en una placa corta,
     * no para cables largos ni para 400 kHz. Lo correcto son resistencias externas de 2,2 a
     * 4,7 kΩ (la calculadora de I²C de FirmLab dice cuál). */
    bool internal_pullups;
} firmlab_i2c_config_t;

/* Un bus listo para usar. Guarda los handles de cada dispositivo que ya se habló, para no
 * agregarlos al driver de ESP-IDF en cada transacción. */
#define FIRMLAB_I2C_MAX_DEVICES 8

typedef struct {
    i2c_master_bus_handle_t bus;
    uint32_t freq_hz;
    struct {
        uint8_t addr;
        i2c_master_dev_handle_t dev;
    } devices[FIRMLAB_I2C_MAX_DEVICES];
    int n_devices;
} firmlab_i2c_t;

/* Los ticks que pide sensor_bus_t.delay_ms(ms) para esperar AL MENOS `ms` (Etapa 21.5).
 * vTaskDelay(n) termina en el n-ésimo cambio de tick, así que dura entre n−1 y n ticks según en qué
 * momento del tick se llame: en la placa, vTaskDelay(1) duró de 1,9 a 8,1 ms con el tick de 10 ms.
 * Por eso: los ticks de `ms` redondeados hacia arriba, más uno. */
static inline TickType_t firmlab_i2c_delay_ticks(uint32_t ms) {
    return (TickType_t)(((uint64_t)ms * configTICK_RATE_HZ + 999) / 1000) + 1;
}

esp_err_t firmlab_i2c_init(firmlab_i2c_t *i2c, const firmlab_i2c_config_t *config);
esp_err_t firmlab_i2c_deinit(firmlab_i2c_t *i2c);

/* Escanea 0x08–0x77 (0x00–0x07 y 0x78–0x7F están reservadas por la especificación I²C).
 * Escribe las que responden en `found` (hasta `max`) y devuelve cuántas son.
 * Es seguro: i2c_master_probe() manda solo la dirección y espera el ACK, sin tocar registros. */
int firmlab_i2c_scan(firmlab_i2c_t *i2c, uint8_t *found, int max);

/* El bus como sensor_bus_t, para los drivers portables. `out` vive lo que viva `i2c`. */
void firmlab_i2c_sensor_bus(firmlab_i2c_t *i2c, sensor_bus_t *out);

#ifdef __cplusplus
}
#endif

#endif /* FIRMLAB_I2C_H */
