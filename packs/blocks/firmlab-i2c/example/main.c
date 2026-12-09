/* Ejemplo mínimo de firmlab-i2c: ¿quién está en el bus? */
#include <stdio.h>
#include "firmlab_i2c.h"
#include "board_pins.h"

void app_main(void) {
    firmlab_i2c_t i2c;
    const firmlab_i2c_config_t config = {
        .port = BOARD_I2C_PORT,
        .scl_io = BOARD_I2C_SCL,
        .sda_io = BOARD_I2C_SDA,
        .freq_hz = BOARD_I2C_HZ,
        .internal_pullups = true,
    };
    if (firmlab_i2c_init(&i2c, &config) != ESP_OK) {
        return;
    }
    uint8_t found[16];
    int n = firmlab_i2c_scan(&i2c, found, 16);
    for (int i = 0; i < n && i < 16; i++) {
        printf("I2C 0x%02X\n", found[i]);
    }
}
