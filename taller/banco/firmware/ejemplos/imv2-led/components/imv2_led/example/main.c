/* Prueba: rojo, verde, azul, apagado y luego parpadeo amarillo. */
#include "imv2_led.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

static void step(const char *name, esp_err_t err) {
    ESP_ERROR_CHECK(err);
    ESP_LOGI("led_test", "%s", name);
    vTaskDelay(pdMS_TO_TICKS(2000));
}

void app_main(void) {
    ESP_ERROR_CHECK(imv2_led_init());
    step("rojo",     imv2_led_set(255, 0, 0));
    step("verde",    imv2_led_set(0, 255, 0));
    step("azul",     imv2_led_set(0, 0, 255));
    step("apagado",  imv2_led_off());
    step("parpadeo amarillo", imv2_led_blink(255, 140, 0, 250, 250));
}
