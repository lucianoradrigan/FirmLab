#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "driver/gpio.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/task.h"
#include "esp_err.h"
#include "esp_log.h"

#define BUTTON_GPIO GPIO_NUM_4  // alternative GPIO_NUM_6
#define LED_GPIO GPIO_NUM_5     // alternative GPIO_NUM_7
static QueueHandle_t events;
static void button_isr(void *arg) {
    uint32_t pin = (uint32_t)(uintptr_t)arg;
    BaseType_t wake = pdFALSE;
    // A full queue deliberately drops the new event.
    xQueueSendFromISR(events, &pin, &wake);
    if (wake) portYIELD_FROM_ISR();
}
void app_main(void) {
    events = xQueueCreate(16, sizeof(uint32_t));
    configASSERT(events);
    gpio_config_t in = {.pin_bit_mask=1ULL<<BUTTON_GPIO,
        .mode=GPIO_MODE_INPUT, .pull_up_en=GPIO_PULLUP_ENABLE,
        .intr_type=GPIO_INTR_NEGEDGE};
    gpio_config_t out = {.pin_bit_mask=1ULL<<LED_GPIO,
        .mode=GPIO_MODE_OUTPUT};
    ESP_ERROR_CHECK(gpio_config(&out));
    ESP_ERROR_CHECK(gpio_config(&in));
    ESP_ERROR_CHECK(gpio_install_isr_service(0));
    ESP_ERROR_CHECK(gpio_isr_handler_add(BUTTON_GPIO,button_isr,
                                        (void *)(uintptr_t)BUTTON_GPIO));
    TickType_t last = 0;
    bool first = true;
    int state = 0;
    uint32_t pin;
    for (;;) {
        if (xQueueReceive(events,&pin,portMAX_DELAY)==pdTRUE) {
            TickType_t now=xTaskGetTickCount();
            if (first || now-last >= pdMS_TO_TICKS(50)) {
                first=false; last=now; state=!state;
                ESP_ERROR_CHECK(gpio_set_level(LED_GPIO,state));
                ESP_LOGI("button","pin=%lu state=%d",
                         (unsigned long)pin,state);
            }
        }
    }
}
