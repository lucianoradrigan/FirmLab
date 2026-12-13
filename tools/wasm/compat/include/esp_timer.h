/* esp_timer.h de la capa de compatibilidad (Etapa 17.5): microsegundos del reloj simulado. */
#ifndef FIRMLAB_WASM_ESP_TIMER_H
#define FIRMLAB_WASM_ESP_TIMER_H

#include <stdint.h>

int64_t esp_timer_get_time(void);

#endif
