/*
 * FreeRTOS.h de la capa de compatibilidad de FirmLab (Etapa 17.5): lo poco de FreeRTOS que usan
 * los bloques de sensores y sus ejemplos, para compilarlos a WebAssembly y correrlos en el
 * navegador contra los modelos de registros de sim-core. NO es FreeRTOS: no hay tareas ni
 * planificador; hay un solo hilo (app_main) y un reloj simulado que avanza en cada espera.
 */
#ifndef FIRMLAB_WASM_FREERTOS_H
#define FIRMLAB_WASM_FREERTOS_H

#include <stdint.h>

typedef uint32_t TickType_t;
typedef int BaseType_t;
typedef unsigned int UBaseType_t;

/* El tick de ESP-IDF por omisión en la ESP32-S3: 100 Hz (10 ms). */
#define configTICK_RATE_HZ 100
#define portTICK_PERIOD_MS (1000 / configTICK_RATE_HZ)
#define pdMS_TO_TICKS(ms) ((TickType_t)(((uint64_t)(ms) * configTICK_RATE_HZ) / 1000))
#define pdTICKS_TO_MS(t) ((uint32_t)((uint64_t)(t) * 1000 / configTICK_RATE_HZ))
#define portMAX_DELAY ((TickType_t)0xffffffffu)
#define pdTRUE 1
#define pdFALSE 0
#define pdPASS 1
#define pdFAIL 0

#endif
