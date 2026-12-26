// POT-10 en ESP-IDF: la fuente completa. STUSB4500, BQ25895 y MAX17048 en SDA GPIO8 y SCL GPIO9; LOAD_ON GPIO10.
#include <driver/gpio.h>
#include <driver/i2c_master.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <stdio.h>

#define HZ 400000
#define LOAD_ON GPIO_NUM_10
enum { CELL_MA = 1600, CELL_COOL_MA = 800 };     // NCR18650B
static const float STOP_PCT = 5, BACK_PCT = 10;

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

static bool write8(i2c_master_dev_handle_t dev, uint8_t reg, uint8_t value) {
    const uint8_t b[2] = {reg, value};
    return i2c_master_transmit(dev, b, 2, 100) == ESP_OK;
}

static i2c_master_dev_handle_t pd, charger;

// Perfil 2: 9 V y 2 A. Vive en RAM: se pierde al desconectar, la memoria del chip no se toca.
static bool ask_9v(void) {
    const uint32_t pdo = (uint32_t)(9000 / 50) << 10 | 2000 / 10;
    bool ok = true;
    for (int i = 0; i < 4; i++) ok &= write8(pd, 0x89 + i, pdo >> (8 * i));
    ok &= write8(pd, 0x70, 2);                   // usa los perfiles 1 y 2
    ok &= write8(pd, 0x51, 0x0D);                // mensaje: soft reset...
    return ok && write8(pd, 0x1A, 0x26);         // ...y enviarlo: se negocia de nuevo
}

static bool set_current(int ma) { return write8(charger, 0x04, ma / 64); }   // REG04: pasos de 64 mA

static bool start_charger(void) {
    bool ok = write8(charger, 0x07, 0x8D);       // sin perro guardián; termina sola; 12 h
    ok &= set_current(CELL_COOL_MA);             // empieza suave, hasta saber la temperatura
    ok &= write8(charger, 0x06, (4192 - 3840) / 16 << 2 | 0x02);   // 4,192 V: nunca sobre 4,20
    ok &= write8(charger, 0x02, 0x70);           // mide cada segundo
    return ok && write8(charger, 0x00, 0x40 | (2000 - 100) / 50);  // hasta 2 A del cargador de pared
}

static void output(gpio_num_t pin, int level) {
    gpio_set_level(pin, level);
    const gpio_config_t cfg = {.pin_bit_mask = 1ULL << pin, .mode = GPIO_MODE_OUTPUT};
    ESP_ERROR_CHECK(gpio_config(&cfg));
}

void app_main(void) {
    output(LOAD_ON, 0);
    bus_start();
    pd = device(0x28);
    charger = device(0x6A);
    const i2c_master_dev_handle_t gauge = device(0x36);
    printf("pd: %s\n", ask_9v() ? "9 V pedidos" : "no contesta");
    printf("cargador: %s\n", start_charger() ? "listo" : "no contesta");
    bool load = false;
    while (true) {
        uint8_t g[2], r[8];
        const bool ok_gauge = read_bytes(gauge, 0x04, g, 2);
        const bool ok_charger = read_bytes(charger, 0x0B, r, 8);
        if (ok_charger && !(r[3] & 0x7F)) {      // el cargador todavía no midió
            vTaskDelay(pdMS_TO_TICKS(200));
            continue;
        }
        // Sin saber cuánto queda, la carga no se prende: es lo seguro.
        const float left = ok_gauge ? (g[0] << 8 | g[1]) / 256.0f : 0;
        if (load ? left < STOP_PCT : left > BACK_PCT) load = !load;
        gpio_set_level(LOAD_ON, load);
        if (ok_gauge && ok_charger) {
            const bool usb = r[0] >> 2 & 1;
            const float ts = 21 + (r[5] & 0x7F) * 0.465f;
            const bool cool = ts > 68;           // bajo unos 10 C
            if (usb) set_current(cool ? CELL_COOL_MA : CELL_MA);
            printf("%s, %.0f %%, celda %.2f V, carga %d mA, TS %.0f %%, salida %s\n", usb ? "USB" : "celda", left,
                   2.304 + (r[3] & 0x7F) * 0.020, (r[7] & 0x7F) * 50, ts, load ? "prendida" : "cortada");
        } else {
            printf("falta un chip en el bus: salida cortada\n");
        }
        vTaskDelay(pdMS_TO_TICKS(2000));
    }
}
