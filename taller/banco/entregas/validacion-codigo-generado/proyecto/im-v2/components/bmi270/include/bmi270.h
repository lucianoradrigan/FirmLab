/*
 * bmi270.h: acelerómetro y giroscopio Bosch BMI270, por I²C.
 *
 * Bloque bmi270 (FirmLab, Etapa 16). Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco),
 * con permiso del dueño del repositorio. Registros y secuencia de arranque de la hoja de datos
 * BST-BMI270-DS000; el archivo de configuración es de Bosch (bmi270_config_file.h, BSD-3-Clause).
 *
 * LO PARTICULAR DE ESTE CHIP
 *     El BMI270 tiene un pequeño procesador adentro y viene "vacío": antes de medir hay que
 *     subirle 8 KB de configuración (hoja de datos, "Initialization"). El orden es:
 *         PWR_CONF = 0 (sin ahorro avanzado) → INIT_CTRL = 0 → archivo a INIT_DATA
 *         → INIT_CTRL = 1 → esperar 20 ms → INTERNAL_STATUS debe decir 1 (init_ok).
 *     Si se salta, el chip responde su CHIP_ID (0x24) pero nunca da datos.
 *
 * ODR Y RANGO
 *     ODR (output data rate) = cuántas muestras por segundo produce. Rango = el máximo que
 *     mide: ±2 g entrega más resolución que ±16 g, pero se satura antes. El dato crudo es un
 *     int16 que cubre ±rango, así que el factor de conversión depende del rango elegido.
 */
#ifndef BMI270_H
#define BMI270_H

#include <stdint.h>
#include "sensor_bus.h"

#ifdef __cplusplus
extern "C" {
#endif

/* SDO a GND: 0x68; SDO a VDDIO: 0x69 (hoja de datos, "Primary interface I2C"). */
#define BMI270_ADDR_LOW   0x68
#define BMI270_ADDR_HIGH  0x69
#define BMI270_CHIP_ID    0x24

typedef struct {
    uint16_t odr_hz;        /* 25, 50, 100, 200, 400, 800 o 1600 (el giroscopio acepta hasta 3200) */
    uint8_t acc_range_g;    /* 2, 4, 8 o 16 */
    uint16_t gyr_range_dps; /* 125, 250, 500, 1000 o 2000 */
} bmi270_settings_t;

typedef struct {
    const sensor_bus_t *bus;
    uint8_t addr;
    bmi270_settings_t settings;
} bmi270_t;

/* Una muestra, en milésimas: mg para la aceleración (1000 = 1 g) y mdps para el giro. */
typedef struct {
    int32_t acc_mg[3];
    int32_t gyr_mdps[3];
} bmi270_reading_t;

/* Reinicia, sube el archivo de configuración, comprueba INTERNAL_STATUS y configura ODR y rangos.
 * SENSOR_ERR_ID si no es un BMI270, SENSOR_ERR_INIT si INTERNAL_STATUS no llega a init_ok,
 * SENSOR_ERR_ARG si la ODR o un rango no existe. */
int bmi270_init(bmi270_t *dev, const sensor_bus_t *bus, uint8_t addr, const bmi270_settings_t *settings);

/* SENSOR_OK con una muestra nueva; SENSOR_ERR_NOT_READY si todavía no hay (no es un fallo). */
int bmi270_read(bmi270_t *dev, bmi270_reading_t *out);

/* El valor de INTERNAL_STATUS (0x21): 0 sin inicializar, 1 init_ok, 2 init_err. */
int bmi270_internal_status(bmi270_t *dev, uint8_t *status);

#ifdef __cplusplus
}
#endif

#endif /* BMI270_H */
