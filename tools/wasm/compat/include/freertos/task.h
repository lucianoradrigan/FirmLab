/* task.h de la capa de compatibilidad (Etapa 17.5): esperar avanza el reloj simulado. */
#ifndef FIRMLAB_WASM_TASK_H
#define FIRMLAB_WASM_TASK_H

#include "freertos/FreeRTOS.h"

#ifdef __cplusplus
extern "C" {
#endif

/* Espera `ticks` ticks: el reloj simulado avanza y la página puede cambiar los sensores. */
void vTaskDelay(TickType_t ticks);
/* Los ticks desde el arranque, en el reloj simulado. */
TickType_t xTaskGetTickCount(void);

#ifdef __cplusplus
}
#endif

#endif
