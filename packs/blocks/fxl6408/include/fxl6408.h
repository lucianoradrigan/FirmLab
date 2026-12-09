/*
 * fxl6408.h: expansor de 8 entradas/salidas por I²C (onsemi FXL6408).
 *
 * Bloque fxl6408 (FirmLab, Etapa 16). Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco),
 * con permiso del dueño del repositorio. Registros de la hoja de datos de onsemi (FXL6408/D).
 *
 * PARA QUÉ SIRVE
 *     Cuando se acaban los GPIO, un expansor agrega 8 pines que se manejan escribiendo
 *     registros por I²C. Cada pin tiene: dirección (entrada o salida), nivel de salida, alta
 *     impedancia (pin "suelto") y pull-up o pull-down.
 *
 * EL PRECIO
 *     Mover un pin del expansor es una transacción I²C completa: unos 100 µs a 400 kHz, contra
 *     unos pocos ns de un GPIO. Si ese pin es el chip select de una microSD por SPI, cada
 *     selección cuesta lo que cientos de bytes de SPI. Por eso una placa que saca el CS de la SD
 *     por un expansor baja el reloj del SPI (Nebula Edge lo dejó en 4 MHz) y por eso el driver de
 *     la SD mantiene el CS bajo toda la sesión en vez de moverlo en cada transferencia.
 */
#ifndef FXL6408_H
#define FXL6408_H

#include <stdint.h>
#include "sensor_bus.h"

#ifdef __cplusplus
extern "C" {
#endif

#define FXL6408_ADDR_LOW   0x43   /* pin ADDR a GND */
#define FXL6408_ADDR_HIGH  0x44   /* pin ADDR a VCC */

typedef struct {
    const sensor_bus_t *bus;
    uint8_t addr;
    uint8_t direction;   /* copia de los registros que se escriben: leer-modificar-escribir */
    uint8_t output;      /* sin releer el chip en cada cambio */
    uint8_t high_z;
} fxl6408_t;

/* Comprueba el fabricante (bits 7:5 = 101), reinicia y deja los 8 pines como entradas. */
int fxl6408_init(fxl6408_t *dev, const sensor_bus_t *bus, uint8_t addr);

/* Deja `pin` (0..7) como salida empujada (no alta impedancia) con el nivel dado. */
int fxl6408_output(fxl6408_t *dev, uint8_t pin, uint8_t level);
int fxl6408_set(fxl6408_t *dev, uint8_t pin, uint8_t level);

/* Deja `pin` como entrada; pull: 0 ninguno, 1 pull-down, 2 pull-up. */
int fxl6408_input(fxl6408_t *dev, uint8_t pin, uint8_t pull);
int fxl6408_get(fxl6408_t *dev, uint8_t pin, uint8_t *level);

#ifdef __cplusplus
}
#endif

#endif /* FXL6408_H */
