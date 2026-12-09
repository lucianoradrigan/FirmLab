/* Ejemplo mínimo del bloque bme688: una lectura por segundo. */
#include <stdio.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "firmlab_i2c.h"
#include "bme688.h"
#include "board_pins.h"

void app_main(void) {
    static firmlab_i2c_t i2c;
    static sensor_bus_t bus;
    static bme688_t bme;
    const firmlab_i2c_config_t config = {
        .port = BOARD_I2C_PORT, .scl_io = BOARD_I2C_SCL, .sda_io = BOARD_I2C_SDA,
        .freq_hz = BOARD_I2C_HZ, .internal_pullups = true,
    };
    if (firmlab_i2c_init(&i2c, &config) != ESP_OK) return;
    firmlab_i2c_sensor_bus(&i2c, &bus);

    const bme688_settings_t settings = {
        .os_temp = 2, .os_press = 4, .os_hum = 1, .heater_temp_c = 300, .heater_ms = 100,
    };
    int err = bme688_init(&bme, &bus, BME688_ADDR_LOW, &settings);
    if (err != SENSOR_OK) {
        printf("BME688 no encontrado (%d)\n", err);
        return;
    }
    for (;;) {
        bme688_reading_t r;
        if (bme688_read(&bme, &r) == SENSOR_OK) {
            printf("T=%d.%02d C  P=%lu Pa  H=%lu.%03lu %%  gas=%lu ohm\n",
                   r.temperature_cc / 100, (r.temperature_cc < 0 ? -r.temperature_cc : r.temperature_cc) % 100,
                   (unsigned long)r.pressure_pa, (unsigned long)(r.humidity_mpct / 1000),
                   (unsigned long)(r.humidity_mpct % 1000), (unsigned long)r.gas_ohm);
        }
        vTaskDelay(pdMS_TO_TICKS(1000));
    }
}
