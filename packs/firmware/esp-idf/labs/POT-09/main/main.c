// POT-09 en ESP-IDF: un nodo a batería que despierta, mide, prende los 5 V solo mientras los usa y duerme.
// EN_5V (TPS61023) GPIO7. Los mA de aquí son de ejemplo: mide los de tu placa.
#include <driver/gpio.h>
#include <esp_adc/adc_cali.h>
#include <esp_adc/adc_cali_scheme.h>
#include <esp_adc/adc_oneshot.h>
#include <esp_sleep.h>
#include <esp_timer.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <stdio.h>

#define EN_5V GPIO_NUM_7
#define SENSOR ADC_CHANNEL_2
#define SLEEP_S 10                               // en el banco, corto; en el campo, 600 o más
static const float CELL_MAH = 3350, USABLE = 0.9f, AWAKE_MA = 80, SLEEP_MA = 0.035f;

static RTC_DATA_ATTR unsigned wakes = 0;         // esta memoria sigue viva al dormir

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

void app_main(void) {
    wakes++;
    adc_start();
    const adc_cali_handle_t cali = channel(SENSOR);
    output(EN_5V, 1);
    vTaskDelay(pdMS_TO_TICKS(100));              // el sensor de 5 V se estabiliza
    const int reading = millivolts(SENSOR, cali, 16);
    gpio_set_level(EN_5V, 0);

    const float awake = esp_timer_get_time() / 1e6f;
    const float average = (AWAKE_MA * awake + SLEEP_MA * SLEEP_S) / (awake + SLEEP_S);
    printf("vez %u: lectura %d mV, despierto %.2f s\n", wakes, reading, awake);
    printf("promedio %.3f mA: %.0f dias\n", average, CELL_MAH * USABLE / average / 24);
    fflush(stdout);
    esp_deep_sleep(SLEEP_S * 1000000ULL);        // despertar es empezar de nuevo por app_main()
}
