/* La placa para la que se compiló (placa_gen.h, desde placas/<id>/placa.json) y su consola. */
#ifndef BANCO_PLACA_H
#define BANCO_PLACA_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "placa_gen.h"

/* Instala el driver de la consola con esos tamaños de búfer y deja stdin/stdout sobre él. */
void consola_iniciar(size_t tx_bytes, size_t rx_bytes);
/* Un byte de la consola si hay uno, sin esperar: 1 si leyó, 0 si no había. */
int consola_leer(uint8_t *c);

/* true si el GPIO no existe, es de flash/PSRAM/USB/arranque o lo usa un bus del perfil. */
bool placa_gpio_reservado(int gpio);

#endif
