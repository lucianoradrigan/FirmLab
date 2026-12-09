/*
 * bme688.h: temperatura, presión, humedad y gas del Bosch BME688, por I²C.
 *
 * Bloque bme688 (FirmLab, Etapa 16). Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco),
 * con permiso del dueño del repositorio. Los registros y las fórmulas de compensación son los
 * de la hoja de datos BST-BME688-DS000 (secciones citadas junto a cada uno).
 *
 * PORTABLE
 *     Solo habla con el bus a través de sensor_bus_t (bloque firmlab-i2c): el mismo archivo
 *     compila en una ESP32-S3, en un Arduino Uno o en una prueba. Por eso todos los enteros
 *     tienen tamaño explícito: en el AVR del Uno un `int` es de 16 bits.
 *
 * CÓMO MIDE (modo forzado, hoja de datos §3.2)
 *     1. Se elige el sobremuestreo de T, P y H y el perfil del calefactor de gas.
 *     2. Se escribe mode = forzado (01) en ctrl_meas: el chip mide UNA vez y vuelve a dormir.
 *     3. Se espera a que new_data_0 (bit 7 de meas_status_0) diga que hay un resultado.
 *     4. Se leen los valores crudos (ADC) y se COMPENSAN con los coeficientes de calibración
 *        que Bosch grabó en cada chip de fábrica. Sin compensar, un ADC no es una temperatura.
 */
#ifndef BME688_H
#define BME688_H

#include <stdint.h>
#include "sensor_bus.h"

#ifdef __cplusplus
extern "C" {
#endif

/* Dirección según el pin SDO: 0x76 a GND, 0x77 a VDDIO (hoja de datos §6.2). */
#define BME688_ADDR_LOW   0x76
#define BME688_ADDR_HIGH  0x77
/* Registro chip_id (0xD0) = 0x61 (§5.3.4). */
#define BME688_CHIP_ID    0x61

/* Coeficientes de calibración de fábrica (§5.3.6 y tabla de parámetros de calibración). */
typedef struct {
    uint16_t par_t1; int16_t par_t2; int8_t par_t3;
    uint16_t par_p1; int16_t par_p2; int8_t par_p3; int16_t par_p4; int16_t par_p5;
    int8_t par_p6; int8_t par_p7; int16_t par_p8; int16_t par_p9; uint8_t par_p10;
    uint16_t par_h1; uint16_t par_h2; int8_t par_h3; int8_t par_h4; int8_t par_h5;
    uint8_t par_h6; int8_t par_h7;
    int8_t par_g1; int16_t par_g2; int8_t par_g3;
    uint8_t res_heat_range; int8_t res_heat_val;
} bme688_calib_t;

/* Sobremuestreo: 1, 2, 4, 8 o 16. Más muestras = menos ruido y más tiempo por medición. */
typedef struct {
    uint8_t os_temp;
    uint8_t os_press;
    uint8_t os_hum;
    uint16_t heater_temp_c;  /* temperatura del calefactor de gas, ej. 300 °C; 0 = sin gas */
    uint16_t heater_ms;      /* tiempo de calentamiento, ej. 100 ms */
} bme688_settings_t;

typedef struct {
    const sensor_bus_t *bus;
    uint8_t addr;
    bme688_settings_t settings;
    bme688_calib_t cal;
    int32_t t_fine;          /* temperatura intermedia: la usan P y H para compensarse */
} bme688_t;

/* Una lectura en unidades físicas. Enteros escalados para no necesitar float en un AVR. */
typedef struct {
    int16_t temperature_cc;    /* centésimas de °C: 2345 = 23,45 °C */
    uint32_t pressure_pa;      /* pascales: 101325 = 1013,25 hPa */
    uint32_t humidity_mpct;    /* milésimas de %HR: 45123 = 45,123 % */
    uint32_t gas_ohm;          /* resistencia del sensor de gas, en ohm. NO es una concentración:
                                  aire más limpio = resistencia más alta, y convertirla exige
                                  calibración aparte (la librería BSEC de Bosch lo hace). */
    uint8_t gas_valid;         /* 1 si el calefactor llegó a temperatura y la medición vale */
} bme688_reading_t;

/* Comprueba el chip_id, lo reinicia, lee la calibración y deja la configuración lista. */
int bme688_init(bme688_t *dev, const sensor_bus_t *bus, uint8_t addr, const bme688_settings_t *settings);

/* Una medición completa en modo forzado. SENSOR_OK, SENSOR_ERR_TIMEOUT o SENSOR_ERR_BUS; si
 * falla, `out` queda intacto (así quien llama distingue un fallo de un cero legítimo). */
int bme688_read(bme688_t *dev, bme688_reading_t *out);

/* Las fórmulas de compensación por separado, para probarlas o enseñarlas sin chip. */
int16_t bme688_compensate_temperature(bme688_t *dev, uint32_t temp_adc);
uint32_t bme688_compensate_pressure(const bme688_t *dev, uint32_t press_adc);
uint32_t bme688_compensate_humidity(const bme688_t *dev, uint16_t hum_adc);
uint32_t bme688_gas_resistance(uint16_t gas_adc, uint8_t gas_range);

#ifdef __cplusplus
}
#endif

#endif /* BME688_H */
