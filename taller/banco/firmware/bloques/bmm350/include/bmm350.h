/*
 * bmm350.h: magnetómetro de 3 ejes Bosch BMM350, por I²C.
 *
 * Bloque bmm350 (FirmLab, Etapa 16). Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco),
 * con permiso del dueño del repositorio. Registros de la hoja de datos BST-BMM350-DS001; la
 * compensación con la OTP sigue la API BMM350 de Bosch (BSD-3-Clause), como el original.
 *
 * DOS COSAS QUE SORPRENDEN
 *     1. En I²C, cada lectura devuelve primero DOS bytes de relleno y después los datos. Un
 *        driver que no lo sabe lee el CHIP_ID como 0x00. Aquí se leen len+2 y se descartan.
 *     2. El chip no entrega microteslas: entrega cuentas de 24 bits. Para convertirlas hacen
 *        falta los coeficientes de fábrica guardados en su OTP (memoria programable una vez):
 *        offset, sensibilidad, deriva con la temperatura (TCO, TCS) y acople entre ejes.
 *
 * BRÚJULA
 *     Con el chip horizontal, el rumbo es atan2(By, Bx). El campo de la Tierra mide entre 25 y
 *     65 µT según el lugar; un imán o un parlante cerca lo tapa por completo.
 */
#ifndef BMM350_H
#define BMM350_H

#include <stdint.h>
#include "sensor_bus.h"

#ifdef __cplusplus
extern "C" {
#endif

#define BMM350_ADDR_LOW   0x14   /* ADSEL a GND */
#define BMM350_ADDR_HIGH  0x15   /* ADSEL a VDDIO */
#define BMM350_CHIP_ID    0x33

typedef struct {
    const sensor_bus_t *bus;
    uint8_t addr;
    /* Coeficientes calculados de la OTP al iniciar (API de Bosch, update_mag_off_sens). */
    float offset[4], sens[4], tco[3], tcs[3], dut_t0, cross[4];
    uint16_t otp[32];      /* [banco] las 32 palabras de la OTP tal como se leyeron */
} bmm350_t;

/* [banco] Los cuatro valores crudos de 24 bits con signo (x, y, z, temperatura). */
typedef struct {
    int32_t raw[4];
} bmm350_raw_t;

typedef struct {
    float mag_ut[3];       /* campo magnético en x, y, z, en µT */
    float temperature_c;   /* temperatura del chip, en °C */
} bmm350_reading_t;

/* ODR en milihertz (25000 = 25 Hz: 1562, 3125, 6250, 12500, 25000, 50000, 100000, 200000 o
 * 400000) y promedio de 1, 2, 4 u 8 muestras. A más ODR, menos promedio permitido. */
int bmm350_init(bmm350_t *dev, const sensor_bus_t *bus, uint8_t addr, uint32_t odr_mhz, uint8_t average);

/* SENSOR_OK con una muestra nueva; SENSOR_ERR_NOT_READY si todavía no hay. */
int bmm350_read(bmm350_t *dev, bmm350_reading_t *out);

/* [banco] Lo mismo que bmm350_read, separado en dos pasos: leer los crudos y compensarlos.
 * bmm350_read(dev, out) == bmm350_read_raw(dev, &r) + bmm350_compensate(dev, &r, out). */
int bmm350_read_raw(bmm350_t *dev, bmm350_raw_t *raw);
void bmm350_compensate(const bmm350_t *dev, const bmm350_raw_t *raw, bmm350_reading_t *out);

#ifdef __cplusplus
}
#endif

#endif /* BMM350_H */
