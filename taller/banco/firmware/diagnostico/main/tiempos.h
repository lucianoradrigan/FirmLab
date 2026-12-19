#ifndef TIEMPOS_H
#define TIEMPOS_H
#include <stdbool.h>
#include <stdint.h>
#include "banco_placa.h"
#include "firmlab_i2c.h"

/* Mide los tiempos de cada paso de los sensores con el bus a 400 kHz y lo deja como estaba. */
void cmd_tiempos(firmlab_i2c_t *i2c, sensor_bus_t *bus, uint32_t hz_normal, bool pullups);
/* BMM350: un comando de PMU (c2) que llega espera_us después de otro (c1). */
void cmd_bmm_pmu(firmlab_i2c_t *i2c, sensor_bus_t *bus, uint32_t hz_normal, bool pullups, int c1, int c2, int espera_us);
#endif
