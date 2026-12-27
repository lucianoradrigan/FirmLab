// POT-10 en ESP-IDF: la fuente completa. STUSB4500, BQ25895 y MAX17048 en SDA GPIO8 y SCL GPIO9; LOAD_ON GPIO10.
#include <driver/gpio.h>
#include <driver/i2c_master.h>
#include <esp_system.h>
#include <esp_timer.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <stdio.h>

#define HZ 400000
#define LOAD_ON GPIO_NUM_10
#define CHG_ON GPIO_NUM_4                         // en alto, un transistor baja /CE y deja cargar
#define VOLTS ((4192 - 3840) / 16 << 2 | 0x02)   // REG06: 4,192 V
#define TIMERS 0x8D                              // REG07: sin su perro guardián, que vuelve a 2,048 A; 12 h
// NCR18650B: 1625 mA, y 812 bajo 10 C. El chip puede dar 5 % más, o 10 % con poca corriente: no lo pasan.
enum { CELL_MAX_MA = 1625, CELL_MA = 1536, CELL_COOL_MA = 704 };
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

// Escribe un límite y lo vuelve a leer: solo vale si quedó.
static bool put(uint8_t reg, uint8_t value) {
    uint8_t back;
    return write8(charger, reg, value) && read_bytes(charger, reg, &back, 1) && back == value;
}
static bool set_current(int ma) { return put(0x04, ma / 64); }   // REG04: pasos de 64 mA

static bool asked;
static bool charging, over;
static int misses;

static void stop_charge(const char *why) {
    gpio_set_level(CHG_ON, 0);                   // /CE vuelve a subir: no depende del bus
    if (charging) printf("carga apagada: %s\n", why);
    charging = false;
}

// Primero los límites, después el permiso. Si uno solo no quedó, la carga sigue apagada.
static void start_charge(void) {
    // Sin este pedido puede llegar otra tensión.
    if (!asked && (asked = ask_9v())) printf("pd: 9 V pedidos\n");
    charging = asked && write8(charger, 0x00, 0x40 | (2000 - 100) / 50)   // hasta 2 A del cargador de pared
               && write8(charger, 0x02, 0x70)    // mide cada segundo
               && put(0x07, TIMERS) && put(0x06, VOLTS) && set_current(CELL_COOL_MA);   // empieza suave
    gpio_set_level(CHG_ON, charging);
    printf(charging ? "cargador: limites comprobados, carga permitida\n" : "cargador: no contesta, carga apagada\n");
}

// Lo que dice el chip (REG0B a REG12), o falso. Tres lecturas malas seguidas, o límites cambiados, apagan.
static bool read_charger(uint8_t *r) {
    uint8_t set[4];                              // REG04 a REG07
    if (!read_bytes(charger, 0x04, set, 4) || !read_bytes(charger, 0x0B, r, 8)) {
        if (++misses >= 3) stop_charge("tres lecturas sin respuesta");
        return false;
    }
    misses = 0;
    if ((set[0] != CELL_MA / 64 && set[0] != CELL_COOL_MA / 64) || set[2] != VOLTS || set[3] != TIMERS)
        stop_charge("el chip cambio sus limites");
    return true;
}

static void output(gpio_num_t pin, int level) {
    gpio_set_level(pin, level);
    const gpio_config_t cfg = {.pin_bit_mask = 1ULL << pin, .mode = GPIO_MODE_OUTPUT};
    ESP_ERROR_CHECK(gpio_config(&cfg));
}

// Vigía: si el bucle se cuelga 5 s, apaga la carga y reinicia. Al reiniciar, una resistencia mantiene CHG_ON en bajo.
static volatile int64_t alive;                   // cuándo pasó el bucle por última vez, us
static void watch(void *arg) {
    if (esp_timer_get_time() - alive < 5000000) return;
    gpio_set_level(CHG_ON, 0);
    gpio_set_level(LOAD_ON, 0);
    esp_restart();
}
static void watch_start(void) {
    const esp_timer_create_args_t args = {.callback = watch, .name = "vigia"};
    esp_timer_handle_t dog;
    ESP_ERROR_CHECK(esp_timer_create(&args, &dog));
    ESP_ERROR_CHECK(esp_timer_start_periodic(dog, 1000000));
}

void app_main(void) {
    output(CHG_ON, 0);
    output(LOAD_ON, 0);
    watch_start();
    bus_start();
    pd = device(0x28);
    charger = device(0x6A);
    const i2c_master_dev_handle_t gauge = device(0x36);
    asked = ask_9v();
    printf("pd: %s\n", asked ? "9 V pedidos" : "no contesta");
    bool load = false;
    while (true) {
        alive = esp_timer_get_time();
        if (!charging && !over) start_charge();
        uint8_t g[2], r[8];
        const bool ok_gauge = read_bytes(gauge, 0x04, g, 2);
        const bool ok_charger = read_charger(r);
        if (ok_charger && !(r[3] & 0x7F)) {      // el cargador todavía no midió
            vTaskDelay(pdMS_TO_TICKS(200));
            continue;
        }
        // Sin saber cuánto queda, la salida no se prende: es lo seguro.
        const float left = ok_gauge ? (g[0] << 8 | g[1]) / 256.0f : 0;
        if (load ? left < STOP_PCT : left > BACK_PCT) load = !load;
        gpio_set_level(LOAD_ON, load);
        if (ok_gauge && ok_charger) {
            const bool usb = r[0] >> 2 & 1;
            const int ma = (r[7] & 0x7F) * 50;
            const float ts = 21 + (r[5] & 0x7F) * 0.465f;
            const bool cool = ts > 68;           // bajo unos 10 C
            printf("%s, %.0f %%, celda %.2f V, carga %d mA, TS %.0f %%, salida %s\n", usb ? "USB" : "celda", left,
                   2.304 + (r[3] & 0x7F) * 0.020, ma, ts, load ? "prendida" : "cortada");
            over = over || ma > CELL_MAX_MA + 50;   // el chip mide de a 50 mA
            if (over) stop_charge("pasa el limite de la celda; revisa y reinicia");
            else if (charging && !set_current(cool ? CELL_COOL_MA : CELL_MA)) stop_charge("una escritura fallo");
        } else {
            printf("falta un chip en el bus: salida %s\n", load ? "prendida" : "cortada");
        }
        vTaskDelay(pdMS_TO_TICKS(misses && charging ? 200 : 2000));
    }
}
