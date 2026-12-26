// MOD-01 en ESP-IDF: el primer programa de una placa propia. Dice cómo arrancó y late una vez por segundo.
// LED con 1 k en GPIO4; consola por UART0 (GPIO43 y GPIO44).
#include <driver/gpio.h>
#include <esp_chip_info.h>
#include <esp_flash.h>
#include <esp_system.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <soc/gpio_reg.h>
#include <stdio.h>

#define LED GPIO_NUM_4

// Los niveles que el chip leyó al soltar EN. Bit 2: GPIO46, bit 3: GPIO0, bit 4: GPIO45, bit 5: GPIO3.
static int strap(int bit) { return REG_READ(GPIO_STRAP_REG) >> bit & 1; }

void app_main(void) {
    esp_chip_info_t chip;
    esp_chip_info(&chip);
    uint32_t flash = 0;
    ESP_ERROR_CHECK(esp_flash_get_size(NULL, &flash));
    printf("chip: ESP32-S3, %d nucleos\nflash: %lu MB\n", chip.cores, (unsigned long)(flash >> 20));
    const int io0 = strap(3), io46 = strap(2);
    printf("al soltar EN: GPIO0=%d GPIO46=%d\n", io0, io46);
    printf("modo: %s\n", io0 ? "arranque desde la flash" : "descarga");
    printf("motivo del reset: %d\n", esp_reset_reason());

    const gpio_config_t cfg = {.pin_bit_mask = 1ULL << LED, .mode = GPIO_MODE_OUTPUT};
    ESP_ERROR_CHECK(gpio_config(&cfg));
    for (unsigned beats = 0;; beats++) {
        gpio_set_level(LED, beats % 2 == 0);
        printf("vivo %u\n", beats);
        vTaskDelay(pdMS_TO_TICKS(1000));
    }
}
