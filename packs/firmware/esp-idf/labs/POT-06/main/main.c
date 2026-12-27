// POT-06 en ESP-IDF: dos celdas en serie con el BQ25887 (0x6B). Se lee cada una, no solo la suma.
// Con una sobre 4,25 V corta la carga y no la reanuda sola, ni al reiniciarse: solo con la orden «sigue».
// SDA GPIO8, SCL GPIO9, con 4,7 k a 3V3.
#include <driver/i2c_master.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <stdio.h>
#include <stdlib.h>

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

static bool write8(i2c_master_dev_handle_t dev, uint8_t reg, uint8_t value) {
    const uint8_t b[2] = {reg, value};
    return i2c_master_transmit(dev, b, 2, 100) == ESP_OK;
}

static i2c_master_dev_handle_t charger;

static int read16(uint8_t reg) {                 // el ADC del chip: 1 mV o 1 mA por cuenta
    uint8_t b[2] = {0, 0};
    read_bytes(charger, reg, b, 2);
    return b[0] << 8 | b[1];
}

// La carga se corta en el propio cargador: REG06, bit 3. Escribe y vuelve a leer.
static bool charge_on(bool on) {
    uint8_t r;
    if (!read_bytes(charger, 0x06, &r, 1) || !write8(charger, 0x06, on ? r | 0x08 : r & ~0x08)) return false;
    return read_bytes(charger, 0x06, &r, 1) && (bool)(r & 0x08) == on;
}

void app_main(void) {
    bus_start();
    charger = device(0x6B);
    uint8_t cb = 0, en = 0x08;
    // El chip no se reinicia con el ESP32: si la carga ya estaba cortada, sigue cortada.
    bool stopped = read_bytes(charger, 0x06, &en, 1) && !(en & 0x08);
    bool ok = write8(charger, 0x05, 0x8D);       // sin perro guardián; termina sola; temporizador
    ok &= write8(charger, 0x00, 0xA0);           // 4,20 V por celda
    ok &= write8(charger, 0x01, 0x54);           // 1,0 A
    ok &= write8(charger, 0x15, 0x80);           // ADC sin parar
    ok &= read_bytes(charger, 0x2A, &cb, 1);
    ok &= write8(charger, 0x2A, cb | 0x40);      // balance automático
    printf("cargador: %s\n", ok ? "listo" : "no contesta");
    while (true) {
        const int pack = read16(0x1D), top = read16(0x1F), bottom = read16(0x26);
        const int highest = top > bottom ? top : bottom;
        if (!pack) {                             // el chip todavía no midió, o no contesta
            vTaskDelay(pdMS_TO_TICKS(200));
            continue;
        }
        if (highest > 4250) stopped = true;      // una celda se pasó: solo una persona la reanuda
        bool go_on = false;
        for (int c = getchar(); c != EOF; c = getchar()) go_on |= c == 's';   // «sigue»; sin nada que leer, no espera
        if (go_on && stopped) {
            if (highest > 4200) printf("no: una celda sigue sobre 4,20 V\n");
            else if (charge_on(true)) {
                stopped = false;
                printf("carga reanudada\n");
            }
        }
        read_bytes(charger, 0x2A, &cb, 1);       // bit 5: está balanceando
        printf("pack %d mV = %d + %d, diferencia %d mV%s\n", pack, top, bottom, abs(top - bottom),
               !(cb & 0x20) ? "" : top > bottom ? ", baja la de arriba" : ", baja la de abajo");
        if (stopped) {                           // en cada vuelta: si el chip perdió la orden, la recibe de nuevo
            const bool off = charge_on(false);
            if (highest > 4250) printf("PELIGRO: la celda de %s esta en %d mV\n", top > bottom ? "arriba" : "abajo", highest);
            printf(off ? "carga detenida: revisa el pack y escribe sigue\n" : "el cargador no obedece: desconecta el USB\n");
        }
        vTaskDelay(pdMS_TO_TICKS(2000));
    }
}
