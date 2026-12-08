#include <stdint.h>
#include "driver/i2c_master.h"
#include "esp_twai.h"
#include "esp_twai_onchip.h"
#include "esp_err.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#define SDA_GPIO 8
#define SCL_GPIO 9
#define CAN_TX 4
#define CAN_RX 5
static uint8_t payload[2];
static twai_frame_t frame = {
    .header.id = 0x123, .buffer = payload, .buffer_len = 2
};

void app_main(void) {
    i2c_master_bus_handle_t bus = NULL;
    i2c_master_dev_handle_t bme = NULL;
    i2c_master_bus_config_t bc = {
        .i2c_port = I2C_NUM_0, .sda_io_num = SDA_GPIO, .scl_io_num = SCL_GPIO,
        .clk_source = I2C_CLK_SRC_DEFAULT, .glitch_ignore_cnt = 7
    };
    ESP_ERROR_CHECK(i2c_new_master_bus(&bc, &bus));
    i2c_device_config_t dc = {
        .dev_addr_length = I2C_ADDR_BIT_LEN_7,
        .device_address = 0x76, .scl_speed_hz = 100000
    };
    ESP_ERROR_CHECK(i2c_master_bus_add_device(bus, &dc, &bme));
    twai_onchip_node_config_t tc = {
        .io_cfg = {.tx=CAN_TX, .rx=CAN_RX, .quanta_clk_out=-1,
                   .bus_off_indicator=-1},
        .bit_timing.bitrate = 500000, .tx_queue_depth = 4,
        .fail_retry_cnt = 3
    };
    twai_node_handle_t can = NULL;
    ESP_ERROR_CHECK(twai_new_node_onchip(&tc, &can));
    ESP_ERROR_CHECK(twai_node_enable(can));
    while (1) {
        uint8_t reg = 0xD0, id = 0;
        esp_err_t e = i2c_master_transmit_receive(
            bme, &reg, 1, &id, 1, 100);
        payload[0] = (e == ESP_OK) ? id : 0;
        payload[1] = (e == ESP_OK && id == 0x61) ? 1 : 0;
        e = twai_node_transmit(can, &frame, 100);
        if (e == ESP_OK)
            e = twai_node_transmit_wait_all_done(can, 500);
        if (e != ESP_OK) {
            ESP_LOGE("lab", "CAN stopped: %s", esp_err_to_name(e));
            ESP_ERROR_CHECK(twai_node_disable(can));
            break;
        }
        ESP_LOGI("lab", "ID=%02x valid=%u", payload[0], payload[1]);
        vTaskDelay(pdMS_TO_TICKS(1000));
    }
    ESP_ERROR_CHECK(i2c_master_bus_rm_device(bme));
    ESP_ERROR_CHECK(i2c_del_master_bus(bus));
}
