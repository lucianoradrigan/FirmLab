#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>
#include "driver/gptimer.h"
#include "driver/gpio.h"
#include "esp_err.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#define MARKER_GPIO GPIO_NUM_5  // alternative GPIO_NUM_7
static bool tick(gptimer_handle_t timer,
                 const gptimer_alarm_event_data_t *edata,
                 void *ctx) {
    BaseType_t wake=pdFALSE;
    vTaskNotifyGiveFromISR((TaskHandle_t)ctx,&wake);
    return wake==pdTRUE;
}
void app_main(void) {
    gpio_config_t pin={.pin_bit_mask=1ULL<<MARKER_GPIO,.mode=GPIO_MODE_OUTPUT};
    ESP_ERROR_CHECK(gpio_config(&pin));
    gptimer_handle_t timer;
    gptimer_config_t cfg={.clk_src=GPTIMER_CLK_SRC_DEFAULT,
        .direction=GPTIMER_COUNT_UP,.resolution_hz=1000000};
    ESP_ERROR_CHECK(gptimer_new_timer(&cfg,&timer));
    gptimer_event_callbacks_t cb={.on_alarm=tick};
    ESP_ERROR_CHECK(gptimer_register_event_callbacks(timer,&cb,
                                            xTaskGetCurrentTaskHandle()));
    gptimer_alarm_config_t alarm={.alarm_count=1000,.reload_count=0,
                                .flags.auto_reload_on_alarm=true};
    ESP_ERROR_CHECK(gptimer_set_alarm_action(timer,&alarm));
    ESP_ERROR_CHECK(gptimer_enable(timer));
    ESP_ERROR_CHECK(gptimer_start(timer));
    int state=0;
    for (;;) {
        uint32_t count=ulTaskNotifyTake(pdTRUE,portMAX_DELAY);
        state=!state;
        ESP_ERROR_CHECK(gpio_set_level(MARKER_GPIO,state));
        if(count>1) ESP_LOGW("timer","pending events=%lu",(unsigned long)count);
    }
}
