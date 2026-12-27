// POT-07 en ESP-IDF: el programa corta la carga a 3,1 V, antes que el protector (2,4 V) y el fusible.
// ADC_BAT GPIO1, DIV_ON GPIO2; LOAD_ON (la carga que se puede cortar) GPIO10.
#include <driver/gpio.h>
#include <esp_adc/adc_cali.h>
#include <esp_adc/adc_cali_scheme.h>
#include <esp_adc/adc_oneshot.h>
#include <esp_attr.h>
#include <esp_system.h>
#include <esp_timer.h>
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

RTC_NOINIT_ATTR static uint32_t memory;          // sobrevive a un reinicio: no olvida que la celda estaba vacía
#define WAS_CUT 0xCE1DA0FF

// Vigía: si el lazo se cuelga 5 s, reinicia; al reiniciar, una resistencia mantiene la carga cortada.
static volatile int64_t alive;
static void watch(void *arg) {
    if (esp_timer_get_time() - alive < 5000000) return;
    gpio_set_level(LOAD_ON, 0);
    esp_restart();
}

void app_main(void) {
    output(DIV_ON, 0);
    output(LOAD_ON, 0);                          // nace cortada: primero mide
    alive = esp_timer_get_time();
    esp_timer_handle_t dog;
    const esp_timer_create_args_t args = {.callback = watch, .name = "vigia"};
    ESP_ERROR_CHECK(esp_timer_create(&args, &dog));
    ESP_ERROR_CHECK(esp_timer_start_periodic(dog, 1000000));
    adc_start();
    const adc_cali_handle_t cali = channel(ADC_BAT);
    int low = 0;
    bool cut = true, first = true;
    while (true) {
        alive = esp_timer_get_time();
        const float v = cell_volts(cali);
        low = v < STOP_V ? low + 1 : 0;          // tres seguidas: un pico no corta
        if (!cut && low >= 3) {
            cut = true;
            memory = WAS_CUT;
            gpio_set_level(LOAD_ON, 0);
            printf("CORTE: celda vacia\n");
        } else if (cut && v > (first && memory != WAS_CUT ? STOP_V : BACK_V)) {
            cut = false;
            memory = 0;
            gpio_set_level(LOAD_ON, 1);
            if (!first) printf("vuelve la carga\n");
        }
        first = false;
        printf("celda %.2f V%s\n", v, cut ? ", carga cortada" : v < WARN_V ? ", poca carga" : "");
        vTaskDelay(pdMS_TO_TICKS(460));
    }
}
