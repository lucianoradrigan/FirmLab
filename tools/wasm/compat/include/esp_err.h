/* esp_err.h de la capa de compatibilidad (Etapa 17.5): los códigos de ESP-IDF que usan los bloques. */
#ifndef FIRMLAB_WASM_ESP_ERR_H
#define FIRMLAB_WASM_ESP_ERR_H

#include <stdint.h>

typedef int esp_err_t;

#define ESP_OK 0
#define ESP_FAIL -1
#define ESP_ERR_NO_MEM 0x101
#define ESP_ERR_INVALID_ARG 0x102
#define ESP_ERR_INVALID_STATE 0x103
#define ESP_ERR_INVALID_SIZE 0x104
#define ESP_ERR_NOT_FOUND 0x105
#define ESP_ERR_NOT_SUPPORTED 0x106
#define ESP_ERR_TIMEOUT 0x107

#ifdef __cplusplus
extern "C" {
#endif

const char *esp_err_to_name(esp_err_t code);
/* Como en ESP-IDF: un error aquí detiene el programa (el lab lo muestra en la consola). */
void firmlab_wasm_abort(const char *what, esp_err_t code, const char *file, int line);
#define ESP_ERROR_CHECK(x)                                                   \
    do {                                                                     \
        esp_err_t err_rc_ = (x);                                             \
        if (err_rc_ != ESP_OK) firmlab_wasm_abort(#x, err_rc_, __FILE__, __LINE__); \
    } while (0)

#ifdef __cplusplus
}
#endif

#endif
