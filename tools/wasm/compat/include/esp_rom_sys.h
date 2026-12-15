/* esp_rom_sys.h de la capa de compatibilidad (Etapa 18.5): una espera activa en microsegundos que
 * avanza el reloj simulado, como esp_rom_delay_us en la ESP32 (sin ceder la CPU). */
#ifndef FIRMLAB_WASM_ESP_ROM_SYS_H
#define FIRMLAB_WASM_ESP_ROM_SYS_H

#include <stdint.h>

void esp_rom_delay_us(uint32_t us);

#endif
