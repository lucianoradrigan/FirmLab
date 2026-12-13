/* esp_log.h de la capa de compatibilidad (Etapa 17.5): ESP_LOGx escribe en la consola del lab con
 * el mismo formato que ESP-IDF ("I (1234) etiqueta: mensaje"), sin colores. */
#ifndef FIRMLAB_WASM_ESP_LOG_H
#define FIRMLAB_WASM_ESP_LOG_H

#include <stdio.h>
#include "freertos/FreeRTOS.h"

#ifdef __cplusplus
extern "C" {
#endif

uint32_t esp_log_timestamp(void);

#define FIRMLAB_WASM_LOG(letter, tag, format, ...) \
    printf(letter " (%lu) %s: " format "\n", (unsigned long)esp_log_timestamp(), tag, ##__VA_ARGS__)
#define ESP_LOGE(tag, format, ...) FIRMLAB_WASM_LOG("E", tag, format, ##__VA_ARGS__)
#define ESP_LOGW(tag, format, ...) FIRMLAB_WASM_LOG("W", tag, format, ##__VA_ARGS__)
#define ESP_LOGI(tag, format, ...) FIRMLAB_WASM_LOG("I", tag, format, ##__VA_ARGS__)
#define ESP_LOGD(tag, format, ...) ((void)(tag))
#define ESP_LOGV(tag, format, ...) ((void)(tag))

#ifdef __cplusplus
}
#endif

#endif
