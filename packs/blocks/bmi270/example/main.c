/* Ejemplo mínimo del bloque bmi270: acelerómetro y giroscopio a 100 Hz, impresos a 10 Hz. */
#include <stdio.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "firmlab_i2c.h"
#include "bmi270.h"
#include "board_pins.h"

void app_main(void) {
    static firmlab_i2c_t i2c;
    static sensor_bus_t bus;
    static bmi270_t imu;
    const firmlab_i2c_config_t config = {
        .port = BOARD_I2C_PORT, .scl_io = BOARD_I2C_SCL, .sda_io = BOARD_I2C_SDA,
        .freq_hz = 400000, .internal_pullups = true,
    };
    if (firmlab_i2c_init(&i2c, &config) != ESP_OK) return;
    firmlab_i2c_sensor_bus(&i2c, &bus);
    const bmi270_settings_t settings = {.odr_hz = 100, .acc_range_g = 4, .gyr_range_dps = 500};
    int err = bmi270_init(&imu, &bus, BMI270_ADDR_LOW, &settings);
    /* INTERNAL_STATUS: 1 = init_ok (el archivo de configuración entró), 2 = init_err. */
    uint8_t status = 0;
    bmi270_internal_status(&imu, &status);
    printf("BMI270 status %u\n", status);
    if (err != SENSOR_OK) {
        printf("BMI270: error %d\n", err);
        return;
    }
    for (;;) {
        bmi270_reading_t r;
        if (bmi270_read(&imu, &r) == SENSOR_OK) {
            printf("acc %ld %ld %ld mg  gyr %ld %ld %ld mdps\n", (long)r.acc_mg[0], (long)r.acc_mg[1],
                   (long)r.acc_mg[2], (long)r.gyr_mdps[0], (long)r.gyr_mdps[1], (long)r.gyr_mdps[2]);
        }
        vTaskDelay(pdMS_TO_TICKS(100));
    }
}
