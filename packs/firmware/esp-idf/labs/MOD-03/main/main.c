// MOD-03 en ESP-IDF: el BME688 (0x76) y el BMI270 (0x68) como chips en tu placa: quién es cada uno.
// SDA GPIO8 y SCL GPIO9 con 4,7 k a 3V3 cada una; CSB a 3V3 en los dos.
#include <driver/gpio.h>
#include <driver/i2c_master.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <stdio.h>

#define HZ 100000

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

typedef struct { const char *name; uint8_t address, reg, id; } chip_t;
static const chip_t CHIPS[] = {{"BME688", 0x76, 0xD0, 0x61}, {"BMI270", 0x68, 0x00, 0x24}};
#define COUNT (sizeof CHIPS / sizeof CHIPS[0])

void app_main(void) {
    // Con el bus en reposo, las dos líneas deben estar en alto: lo hacen las resistencias.
    const gpio_config_t in = {.pin_bit_mask = 1ULL << 8 | 1ULL << 9, .mode = GPIO_MODE_INPUT};
    ESP_ERROR_CHECK(gpio_config(&in));
    printf("en reposo: SDA=%d SCL=%d\n", gpio_get_level(GPIO_NUM_8), gpio_get_level(GPIO_NUM_9));
    bus_start();
    i2c_master_dev_handle_t dev[COUNT];
    for (size_t i = 0; i < COUNT; i++) dev[i] = device(CHIPS[i].address);
    while (true) {
        int good = 0;
        for (size_t i = 0; i < COUNT; i++) {
            const chip_t *c = &CHIPS[i];
            uint8_t id = 0;
            if (!read_bytes(dev[i], c->reg, &id, 1)) {
                printf("%s 0x%02X: no contesta\n", c->name, c->address);
                continue;
            }
            printf("%s 0x%02X: ID 0x%02X %s\n", c->name, c->address, id, id == c->id ? "correcto" : "NO es el esperado");
            good += id == c->id;
        }
        printf("chips correctos: %d de %d\n", good, (int)COUNT);
        vTaskDelay(pdMS_TO_TICKS(2000));
    }
}
