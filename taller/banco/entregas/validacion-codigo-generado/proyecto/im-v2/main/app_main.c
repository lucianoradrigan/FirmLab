/* IM-V2 — proyecto «IM-V2 sensores». Generado por FirmLab a partir del proyecto:
 * los pines salen del cableado (board_pins.h). Si cambias un cable en FirmLab, vuelve a generar y
 * este archivo cambia; lo que escribiste tú en el proyecto no se toca. */

#include <stdarg.h>
#include <stdbool.h>
#include <stdio.h>
#include <string.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "driver/gpio.h"
#include "firmlab_i2c.h"
#include "bme688.h"
#include "bmi270.h"
#include "bmm350.h"
#include "board_pins.h"

/* Cada vuelta del lazo: 1000 ms. */
#define PERIOD_MS 1000

/* Todo lo que el programa imprime pasa por aquí: la consola serie (UART0 o el USB). */
static void say(const char *fmt, ...) {
    va_list ap;
    va_start(ap, fmt);
    vprintf(fmt, ap);
    va_end(ap);
}

static firmlab_i2c_t i2c;
static sensor_bus_t i2c_bus;
static bme688_t bme688;
static bool bme688_ok;
static bme688_reading_t bme688_r;
static bmi270_t bmi270;
static bool bmi270_ok;
static bmi270_reading_t bmi270_r;
static bmm350_t bmm350;
static bool bmm350_ok;

static void sensors_init(void) {
    const firmlab_i2c_config_t config = {
        .port = BOARD_I2C_PORT, .scl_io = BOARD_I2C_SCL, .sda_io = BOARD_I2C_SDA,
        .freq_hz = BOARD_I2C_HZ, .internal_pullups = true,
    };
    if (firmlab_i2c_init(&i2c, &config) != ESP_OK) {
        say("I2C: no se pudo iniciar el bus\n");
        return;
    }
    firmlab_i2c_sensor_bus(&i2c, &i2c_bus);
    const sensor_bus_t *bus = &i2c_bus;
    (void)bus;
    /* BME688: sobremuestreo x2/x4/x1 y el calefactor a 300 °C por 100 ms. bme688_init lee el
     * chip_id, lo reinicia (espera los 10 ms que pide) y lee la calibración de fábrica. */
    const bme688_settings_t bme688_cfg = {.os_temp = 2, .os_press = 4, .os_hum = 1, .heater_temp_c = 300, .heater_ms = 100};
    bme688_ok = bme688_init(&bme688, bus, BME688_ADDR, &bme688_cfg) == SENSOR_OK;
    say("bme688: %s\n", bme688_ok ? "listo" : "no responde (revisa SDA, SCL y la dirección)");
    /* BMI270: bmi270_init lo reinicia, espera los 2 ms del reinicio (antes no responde: NACK),
     * sube el archivo de configuración y espera INTERNAL_STATUS = init_ok. */
    const bmi270_settings_t bmi270_cfg = {.odr_hz = 100, .acc_range_g = 4, .gyr_range_dps = 500};
    bmi270_ok = bmi270_init(&bmi270, bus, BMI270_ADDR, &bmi270_cfg) == SENSOR_OK;
    say("bmi270: %s\n", bmi270_ok ? "listo" : "no responde (revisa SDA, SCL y la dirección)");
    /* BMM350: 100 Hz con promedio de 4; bmm350_init lee la OTP para corregir cada eje. */
    bmm350_ok = bmm350_init(&bmm350, bus, BMM350_ADDR, 100000, 2) == SENSOR_OK;
    say("bmm350: %s\n", bmm350_ok ? "listo" : "no responde (revisa SDA, SCL y la dirección)");
}

void app_main(void) {
    say("\nIM-V2: proyecto «IM-V2 sensores» (FirmLab)\n");
    sensors_init();

    for (uint32_t seq = 0;; seq++) {
        /* Modo forzado: una medición (unos 120 ms con el calefactor) y bme688_read espera new_data
         * en vez de leer a ciegas. */
        if (bme688_ok && bme688_read(&bme688, &bme688_r) == SENSOR_OK) {
            say("bme688: %ld.%02ld C  %ld Pa  %ld.%03ld %%HR\n", (long)(bme688_r.temperature_cc / 100), (long)((bme688_r.temperature_cc < 0 ? -bme688_r.temperature_cc : bme688_r.temperature_cc) % 100),
                (long)bme688_r.pressure_pa, (long)(bme688_r.humidity_mpct / 1000), (long)(bme688_r.humidity_mpct % 1000));
        }
        /* SENSOR_ERR_NOT_READY no es un error: todavía no hay una muestra nueva. */
        if (bmi270_ok && bmi270_read(&bmi270, &bmi270_r) == SENSOR_OK) {
            say("bmi270: acc %ld %ld %ld mg\n", (long)bmi270_r.acc_mg[0], (long)bmi270_r.acc_mg[1], (long)bmi270_r.acc_mg[2]);
        }
        bmm350_reading_t bmm350_r;
        if (bmm350_ok && bmm350_read(&bmm350, &bmm350_r) == SENSOR_OK) {
            say("bmm350: %ld %ld %ld uT\n", (long)bmm350_r.mag_ut[0], (long)bmm350_r.mag_ut[1], (long)bmm350_r.mag_ut[2]);
        }
        vTaskDelay(pdMS_TO_TICKS(PERIOD_MS));
    }
}
