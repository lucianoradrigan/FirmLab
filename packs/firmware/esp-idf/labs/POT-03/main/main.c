// POT-03 en ESP-IDF: una máquina de estados que mira al BQ24074, con límites propios de temperatura y tiempo.
// /PGOOD GPIO4, /CHG GPIO5, CHG_OFF (/CE) GPIO6; TS en GPIO7; la celda por 100k y 220k en GPIO1.
#include <driver/gpio.h>
#include <esp_adc/adc_cali.h>
#include <esp_adc/adc_cali_scheme.h>
#include <esp_adc/adc_oneshot.h>
#include <esp_timer.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <stdio.h>

#define PGOOD GPIO_NUM_4
#define CHG GPIO_NUM_5
#define CHG_OFF GPIO_NUM_6
#define TS ADC_CHANNEL_6
#define CELL ADC_CHANNEL_0
// 75 uA por un termistor 103AT: menos tensión es más calor.
enum { COLD_MV = 1450, COLD_BACK_MV = 1300, HOT_MV = 380, HOT_BACK_MV = 430, LIMIT_S = 7 * 3600 };

typedef enum { NO_USB, PRECHARGE, CURRENT, VOLTAGE, DONE, COLD, HOT, TIMEOUT } state_t;
static const char *NAMES[] = {"sin USB", "precarga", "corriente constante", "tension constante", "completa", "muy fria", "muy caliente", "demasiado tiempo"};

static state_t next(state_t now, bool usb, bool charging, bool blinking, float volts, int ts, int64_t seconds) {
    if (!usb) return NO_USB;                     // desconectar borra cualquier falla
    if (now == TIMEOUT) return TIMEOUT;
    if (ts > COLD_MV || (now == COLD && ts > COLD_BACK_MV)) return COLD;
    if (ts < HOT_MV || (now == HOT && ts < HOT_BACK_MV)) return HOT;
    if (now == COLD || now == HOT) return PRECHARGE;
    if (seconds > LIMIT_S || blinking) return TIMEOUT;   // /CHG parpadea: venció el temporizador del chip
    if (!charging) return DONE;
    if (volts < 3.0f) return PRECHARGE;
    return volts < 4.1f ? CURRENT : VOLTAGE;     // 4,2 V menos lo que puede errar el ADC
}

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

static void input_pullup(gpio_num_t pin) {
    const gpio_config_t cfg = {.pin_bit_mask = 1ULL << pin, .mode = GPIO_MODE_INPUT, .pull_up_en = GPIO_PULLUP_ENABLE};
    ESP_ERROR_CHECK(gpio_config(&cfg));
}

void app_main(void) {
    input_pullup(PGOOD);
    input_pullup(CHG);
    output(CHG_OFF, 0);
    adc_start();
    const adc_cali_handle_t cell = channel(CELL), ntc = channel(TS);
    state_t state = NO_USB;
    int64_t since = 0, changed = 0;
    bool last = false;
    int flips = 0;
    for (unsigned tenths = 0;; tenths++) {
        const int64_t now = esp_timer_get_time();
        const bool low = !gpio_get_level(CHG);
        if (low != last) {
            last = low;
            changed = now;
            flips++;
        }
        const int64_t quiet = (now - changed) / 1000;
        if (quiet > 1000) flips = 0;
        const float volts = millivolts(CELL, cell, 8) * (100 + 220) / 220 / 1000.0f;
        const int ts = millivolts(TS, ntc, 8);
        const state_t was = state;
        state = next(state, !gpio_get_level(PGOOD), low || quiet < 600, flips >= 4, volts, ts, (now - since) / 1000000);
        if (state != was) {
            if (was == NO_USB) since = now;
            printf("estado: %s\n", NAMES[state]);
            gpio_set_level(CHG_OFF, state == COLD || state == HOT || state == TIMEOUT);
            vTaskDelay(pdMS_TO_TICKS(50));       // el cargador tarda en cambiar /CHG
        }
        if (tenths % 20 == 0) printf("%s: %.2f V, TS %d mV\n", NAMES[state], volts, ts);
        vTaskDelay(pdMS_TO_TICKS(100));
    }
}
