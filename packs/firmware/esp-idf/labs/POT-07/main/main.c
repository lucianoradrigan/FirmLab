// POT-07 en ESP-IDF: el programa corta la carga a 3,1 V, antes que el protector (2,4 V) y el fusible.
// ADC_BAT GPIO1, DIV_ON GPIO2; LOAD_ON (la carga que se puede cortar) GPIO10.
#include <driver/gpio.h>
#include <esp_adc/adc_cali.h>
#include <esp_adc/adc_cali_scheme.h>
#include <esp_adc/adc_oneshot.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <stdio.h>

#define DIV_ON GPIO_NUM_2
#define LOAD_ON GPIO_NUM_10
#define ADC_BAT ADC_CHANNEL_0
#define SETTLE_MS 40
#define SAMPLES 32
static const float RATIO = 2.0f;
static const float WARN_V = 3.4f, STOP_V = 3.1f, BACK_V = 3.6f;   // para volver pide más que para cortar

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

void app_main(void) {
    output(DIV_ON, 0);
    output(LOAD_ON, 1);
    adc_start();
    const adc_cali_handle_t cali = channel(ADC_BAT);
    int low = 0;
    bool cut = false;
    while (true) {
        const float v = cell_volts(cali);
        low = v < STOP_V ? low + 1 : 0;          // tres seguidas: un pico no corta
        if (!cut && low >= 3) {
            cut = true;
            gpio_set_level(LOAD_ON, 0);
            printf("CORTE: celda vacia\n");
        } else if (cut && v > BACK_V) {
            cut = false;
            gpio_set_level(LOAD_ON, 1);
            printf("vuelve la carga\n");
        }
        printf("celda %.2f V%s\n", v, cut ? ", carga cortada" : v < WARN_V ? ", poca carga" : "");
        vTaskDelay(pdMS_TO_TICKS(460));
    }
}
