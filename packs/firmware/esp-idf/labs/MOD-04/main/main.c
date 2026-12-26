// MOD-04 en ESP-IDF: la prueba de una placa recién armada, de lo que sostiene a lo demás hacia arriba.
// Se detiene en la primera que falla. BME688 (0x76) y BMI270 (0x68) en SDA GPIO8 y SCL GPIO9.
#include <driver/i2c_master.h>
#include <esp_flash.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <stdio.h>

#define HZ 400000

static i2c_master_bus_handle_t bus;

static i2c_master_dev_handle_t device(uint8_t address) {
    const i2c_device_config_t cfg = {.dev_addr_length = I2C_ADDR_BIT_LEN_7, .device_address = address, .scl_speed_hz = HZ};
    i2c_master_dev_handle_t dev;
    ESP_ERROR_CHECK(i2c_master_bus_add_device(bus, &cfg, &dev));
    return dev;
}

static void bus_start(void) {
    const i2c_master_bus_config_t cfg = {
        .i2c_port = I2C_NUM_0, .sda_io_num = GPIO_NUM_8, .scl_io_num = GPIO_NUM_9,
        .clk_source = I2C_CLK_SRC_DEFAULT, .glitch_ignore_cnt = 7,
    };
    ESP_ERROR_CHECK(i2c_new_master_bus(&cfg, &bus));
}

static bool read_bytes(i2c_master_dev_handle_t dev, uint8_t reg, uint8_t *out, size_t n) {
    return i2c_master_transmit_receive(dev, &reg, 1, out, n, 100) == ESP_OK;
}

static i2c_master_dev_handle_t bme, bmi;

static bool is(i2c_master_dev_handle_t dev, uint8_t reg, uint8_t id) {
    uint8_t got = 0;
    return read_bytes(dev, reg, &got, 1) && got == id;
}

static bool memory(void) {
    uint32_t size = 0;
    return esp_flash_get_size(NULL, &size) == ESP_OK && size >= 4u << 20;
}
static bool environment(void) { return is(bme, 0xD0, 0x61); }
static bool motion(void) { return is(bmi, 0x00, 0x24); }
// 200 lecturas seguidas sin un fallo: un bus con flancos lentos pasa una y pierde alguna.
static bool steady(void) {
    for (int i = 0; i < 200; i++)
        if (!environment()) return false;
    return true;
}

static const struct { const char *name; bool (*run)(void); const char *look; } TESTS[] = {
    {"flash", memory, "el modulo o su variante"},
    {"BME688", environment, "su alimentacion, SDA, SCL y SDO"},
    {"BMI270", motion, "su alimentacion, CSB y SDO"},
    {"bus firme", steady, "las resistencias de SDA y SCL"},
};

void app_main(void) {
    bus_start();
    bme = device(0x76);
    bmi = device(0x68);
    vTaskDelay(pdMS_TO_TICKS(50));
    printf("prueba de la placa\n");
    for (size_t i = 0; i < sizeof TESTS / sizeof TESTS[0]; i++) {
        const bool ok = TESTS[i].run();
        printf("%s: %s\n", TESTS[i].name, ok ? "ok" : "FALLA");
        if (!ok) {
            printf("revisa %s\n", TESTS[i].look);
            return;
        }
    }
    printf("placa APROBADA\n");
}
