#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "driver/spi_master.h"
#include "esp_err.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#define SPI_MOSI 11
#define SPI_MISO 13
#define SPI_SCLK 12
#define SPI_CS 10  // alternative 7
static spi_device_handle_t dev;
static int read_channel(unsigned ch) {
    spi_transaction_t t={0};
    t.length=24;
    t.flags=SPI_TRANS_USE_TXDATA | SPI_TRANS_USE_RXDATA;
    t.tx_data[0]=1;
    t.tx_data[1]=(8U|ch)<<4;
    t.tx_data[2]=0;
    ESP_ERROR_CHECK(spi_device_polling_transmit(dev,&t));
    return ((t.rx_data[1]&3)<<8)|t.rx_data[2];
}
void app_main(void) {
    spi_bus_config_t bus={.mosi_io_num=SPI_MOSI,.miso_io_num=SPI_MISO,
        .sclk_io_num=SPI_SCLK,.quadwp_io_num=-1,.quadhd_io_num=-1,
        .data4_io_num=-1,.data5_io_num=-1,
        .data6_io_num=-1,.data7_io_num=-1};
    ESP_ERROR_CHECK(spi_bus_initialize(SPI2_HOST,&bus,SPI_DMA_DISABLED));
    spi_device_interface_config_t cfg={.clock_speed_hz=500000,
        .mode=0,.spics_io_num=SPI_CS,.queue_size=1};
    ESP_ERROR_CHECK(spi_bus_add_device(SPI2_HOST,&cfg,&dev));
    for (;;) {
        int code=read_channel(0);
        ESP_LOGI("mcp3008","code=%d",code);
        vTaskDelay(pdMS_TO_TICKS(100));
    }
}
