// Seven-bit address probe: not a universal sensor discovery protocol.
#include "driver/gpio.h"
#include "driver/i2c_master.h"
#include "esp_check.h"
#include "esp_err.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#define SDA_GPIO GPIO_NUM_8
#define SCL_GPIO GPIO_NUM_9
static const char *TAG = "I2C_PROBE";

void app_main(void)
{
    // Physical external 3.3-V pull-ups must be checked before operation.
    const i2c_master_bus_config_t cfg = {
        .i2c_port = I2C_NUM_0,
        .sda_io_num = SDA_GPIO,
        .scl_io_num = SCL_GPIO,
        .clk_source = I2C_CLK_SRC_DEFAULT,
        .glitch_ignore_cnt = 7,
        .flags.enable_internal_pullup = true, // weak fallback, not design validation
    };
    i2c_master_bus_handle_t bus = NULL;
    ESP_ERROR_CHECK(i2c_new_master_bus(&cfg, &bus));
    unsigned found = 0;
    for (int a = 0x08; a <= 0x77; ++a) {
        esp_err_t e = i2c_master_probe(bus, a, 50);
        if (e == ESP_OK) {
            ESP_LOGI(TAG, "ACK at 7-bit address 0x%02x", a);
            found++;
        } else if (e != ESP_ERR_NOT_FOUND) {
            ESP_LOGW(TAG, "probe 0x%02x: %s", a, esp_err_to_name(e));
        }
        vTaskDelay(pdMS_TO_TICKS(10));
    }
    ESP_LOGI(TAG, "scan complete, found=%u", found);
    ESP_ERROR_CHECK(i2c_del_master_bus(bus));
}
