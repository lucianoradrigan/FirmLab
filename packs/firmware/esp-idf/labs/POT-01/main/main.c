// POT-01 en ESP-IDF: la tensión de una celda por el ADC, con divisor conectado solo para medir.
// ADC_BAT en GPIO1 (ADC1, canal 0) y DIV_ON en GPIO2.
#include <driver/gpio.h>
#include <esp_adc/adc_cali.h>
#include <esp_adc/adc_cali_scheme.h>
#include <esp_adc/adc_oneshot.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <stdio.h>

#define DIV_ON GPIO_NUM_2
#define ADC_BAT ADC_CHANNEL_0
#define SETTLE_MS 40                            // 7 veces 50k x 100 nF son 35 ms; el tick es de 10
#define SAMPLES 64
static const float RATIO = (100.0f + 100.0f) / 100.0f;
static const float FIX_V = 0.0f;                // tu corrección: multímetro menos lectura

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
    adc_start();
    const adc_cali_handle_t cali = channel(ADC_BAT);
    while (true) {
        const float v = cell_volts(cali);
        printf("celda: %.3f V, corregida: %.3f V\n", v, v + FIX_V);
        vTaskDelay(pdMS_TO_TICKS(960));
    }
}
