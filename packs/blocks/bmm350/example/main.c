/* Ejemplo mínimo del bloque bmm350: una brújula. Con el chip horizontal, rumbo = atan2(By, Bx). */
#include <math.h>
#include <stdio.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "firmlab_i2c.h"
#include "bmm350.h"
#include "board_pins.h"

void app_main(void) {
    static firmlab_i2c_t i2c;
    static sensor_bus_t bus;
    static bmm350_t mag;
    const firmlab_i2c_config_t config = {
        .port = BOARD_I2C_PORT, .scl_io = BOARD_I2C_SCL, .sda_io = BOARD_I2C_SDA,
        .freq_hz = BOARD_I2C_HZ, .internal_pullups = true,
    };
    if (firmlab_i2c_init(&i2c, &config) != ESP_OK) return;
    firmlab_i2c_sensor_bus(&i2c, &bus);
    int err = bmm350_init(&mag, &bus, BMM350_ADDR_LOW, 25000, 4);
    if (err != SENSOR_OK) {
        printf("BMM350: error %d\n", err);
        return;
    }
    for (;;) {
        bmm350_reading_t r;
        if (bmm350_read(&mag, &r) == SENSOR_OK) {
            float heading = atan2f(r.mag_ut[1], r.mag_ut[0]) * 180.0f / (float)M_PI;
            if (heading < 0) heading += 360.0f;
            printf("B = %.1f %.1f %.1f uT  rumbo %.0f grados\n", r.mag_ut[0], r.mag_ut[1], r.mag_ut[2], heading);
        }
        vTaskDelay(pdMS_TO_TICKS(200));
    }
}
