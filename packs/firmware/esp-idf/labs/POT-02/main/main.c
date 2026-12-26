// POT-02 en ESP-IDF: la misma celda por el ADC y por un MAX17048 (0x36).
// ADC_BAT GPIO1, DIV_ON GPIO2; el medidor en SDA GPIO8 y SCL GPIO9.
#include <driver/i2c_master.h>
#include <driver/gpio.h>
#include <esp_adc/adc_cali.h>
#include <esp_adc/adc_cali_scheme.h>
#include <esp_adc/adc_oneshot.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <stdio.h>

#define DIV_ON GPIO_NUM_2
#define ADC_BAT ADC_CHANNEL_0
#define SETTLE_MS 40
#define SAMPLES 64
#define HZ 400000
static const float RATIO = 2.0f;

static adc_oneshot_unit_handle_t adc;

// Cada canal con su calibración de fábrica (ajuste por curva): sin ella, el error pasa de +-50 mV.
static adc_cali_handle_t channel(adc_channel_t ch) {
    const adc_oneshot_chan_cfg_t cfg = {.atten = ADC_ATTEN_DB_12, .bitwidth = ADC_BITWIDTH_12};
    ESP_ERROR_CHECK(adc_oneshot_config_channel(adc, ch, &cfg));
    const adc_cali_curve_fitting_config_t fit = {.unit_id = ADC_UNIT_1, .chan = ch, .atten = ADC_ATTEN_DB_12, .bitwidth = ADC_BITWIDTH_12};
    adc_cali_handle_t cali;
    ESP_ERROR_CHECK(adc_cali_create_scheme_curve_fitting(&fit, &cali));
    return cali;
}

static void adc_start(void) {
    const adc_oneshot_unit_init_cfg_t cfg = {.unit_id = ADC_UNIT_1};
    ESP_ERROR_CHECK(adc_oneshot_new_unit(&cfg, &adc));
}

static int millivolts(adc_channel_t ch, adc_cali_handle_t cali, int samples) {
    int sum = 0;
    for (int i = 0; i < samples; i++) {
        int raw = 0, mv = 0;
        ESP_ERROR_CHECK(adc_oneshot_read(adc, ch, &raw));
        ESP_ERROR_CHECK(adc_cali_raw_to_voltage(cali, raw, &mv));
        sum += mv;
    }
    return sum / samples;
}

static void output(gpio_num_t pin, int level) {
    gpio_set_level(pin, level);
    const gpio_config_t cfg = {.pin_bit_mask = 1ULL << pin, .mode = GPIO_MODE_OUTPUT};
    ESP_ERROR_CHECK(gpio_config(&cfg));
}

static float cell_volts(adc_cali_handle_t cali) {
    gpio_set_level(DIV_ON, 1);                 // conecta el divisor solo para medir
    vTaskDelay(pdMS_TO_TICKS(SETTLE_MS));
    const int mv = millivolts(ADC_BAT, cali, SAMPLES);
    gpio_set_level(DIV_ON, 0);
    return mv / 1000.0f * RATIO;
}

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

// Tensión en reposo de una celda de litio (curva ilustrativa): con carga conectada, baja y engaña.
static int percent_from(float v) {
    static const float V[] = {3.00f, 3.45f, 3.68f, 3.74f, 3.80f, 3.87f, 3.98f, 4.20f};
    static const int P[] = {0, 5, 10, 20, 40, 60, 80, 100};
    if (v <= V[0]) return 0;
    for (int i = 1; i < 8; i++)
        if (v < V[i]) return P[i - 1] + (P[i] - P[i - 1]) * (v - V[i - 1]) / (V[i] - V[i - 1]);
    return 100;
}

void app_main(void) {
    output(DIV_ON, 0);
    adc_start();
    const adc_cali_handle_t cali = channel(ADC_BAT);
    bus_start();
    const i2c_master_dev_handle_t gauge = device(0x36);
    while (true) {
        const float v = cell_volts(cali);
        uint8_t b[4];                            // VCELL y SOC, cada uno con el byte alto primero
        printf("adc: %.2f V, %d %%", v, percent_from(v));
        if (read_bytes(gauge, 0x02, b, 4))
            printf(" | medidor: %.3f V, %.0f %%\n", (b[0] << 8 | b[1]) * 78.125e-6, (b[2] << 8 | b[3]) / 256.0);
        else
            printf(" | medidor: no contesta\n");
        vTaskDelay(pdMS_TO_TICKS(1000));
    }
}
