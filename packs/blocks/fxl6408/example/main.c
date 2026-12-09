/* Ejemplo mínimo del bloque fxl6408: el IO0 del expansor como un chip select que parpadea, y el
 * IO7 como entrada con pull-up. Cada cambio de nivel es una transacción I²C. */
#include <stdio.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "firmlab_i2c.h"
#include "fxl6408.h"
#include "board_pins.h"

void app_main(void) {
    static firmlab_i2c_t i2c;
    static sensor_bus_t bus;
    static fxl6408_t io;
    const firmlab_i2c_config_t config = {
        .port = BOARD_I2C_PORT, .scl_io = BOARD_I2C_SCL, .sda_io = BOARD_I2C_SDA,
        .freq_hz = 400000, .internal_pullups = true,
    };
    if (firmlab_i2c_init(&i2c, &config) != ESP_OK) return;
    firmlab_i2c_sensor_bus(&i2c, &bus);
    if (fxl6408_init(&io, &bus, FXL6408_ADDR_HIGH) != SENSOR_OK) {
        printf("FXL6408 no responde\n");
        return;
    }
    fxl6408_output(&io, 0, 1);   /* CS en alto = dispositivo no seleccionado */
    fxl6408_input(&io, 7, 2);
    for (uint8_t level = 0;; level ^= 1) {
        fxl6408_set(&io, 0, level);
        uint8_t in = 0;
        fxl6408_get(&io, 7, &in);
        printf("IO0=%u IO7=%u\n", level, in);
        vTaskDelay(pdMS_TO_TICKS(500));
    }
}
