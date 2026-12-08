// Teaching example: ADC1 channel 3 usually maps to GPIO4 on ESP32-S3.
// Verify the package and board pinout, attenuation and analog voltage limits.
#include <float.h>
#include <math.h>
#include <stdint.h>
#include "esp_adc/adc_oneshot.h"
#include "esp_adc/adc_cali.h"
#include "esp_adc/adc_cali_scheme.h"
#include "esp_err.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#define COUNT 256
#define CHANNEL ADC_CHANNEL_3
static const char *TAG = "ADC_LAB";

void app_main(void)
{
    adc_oneshot_unit_handle_t adc = NULL;
    adc_oneshot_unit_init_cfg_t uc = { .unit_id = ADC_UNIT_1 };
    ESP_ERROR_CHECK(adc_oneshot_new_unit(&uc, &adc));
    adc_oneshot_chan_cfg_t cc = {
        .atten = ADC_ATTEN_DB_12, .bitwidth = ADC_BITWIDTH_DEFAULT
    };
    ESP_ERROR_CHECK(adc_oneshot_config_channel(adc, CHANNEL, &cc));

    adc_cali_handle_t cal = NULL;
    adc_cali_curve_fitting_config_t cal_cfg = {
        .unit_id = ADC_UNIT_1, .chan = CHANNEL,
        .atten = ADC_ATTEN_DB_12,
        .bitwidth = ADC_BITWIDTH_DEFAULT,
    };
    esp_err_t cal_status = adc_cali_create_scheme_curve_fitting(&cal_cfg, &cal);
    if (cal_status != ESP_OK) {
        ESP_LOGW(TAG, "ADC calibration unavailable: %s", esp_err_to_name(cal_status));
    }

    // Welford online mean/variance: bounded memory, sample standard deviation.
    double avg = 0.0, m2 = 0.0;
    int min_code = INT32_MAX, max_code = INT32_MIN;
    int64_t mv_sum = 0; unsigned mv_count = 0;
    for (unsigned n = 1; n <= COUNT; ++n) {
        int raw = 0;
        ESP_ERROR_CHECK(adc_oneshot_read(adc, CHANNEL, &raw));
        if (raw < min_code) min_code = raw;
        if (raw > max_code) max_code = raw;
        const double delta = raw - avg;
        avg += delta / n;
        m2 += delta * (raw - avg);
        if (cal_status == ESP_OK) {
            int mv = 0;
            if (adc_cali_raw_to_voltage(cal, raw, &mv) == ESP_OK) {
                mv_sum += mv;
                mv_count++;
            }
        }
        vTaskDelay(pdMS_TO_TICKS(20));
    }
    ESP_LOGI(TAG, "raw mean=%.2f stddev=%.2f min=%d max=%d",
             avg, sqrt(m2 / (COUNT - 1)), min_code, max_code);
    if (mv_count) ESP_LOGI(TAG, "calibrated mean=%lld mV",
                            (long long)(mv_sum / mv_count));
    else ESP_LOGW(TAG, "calibrated voltage not available; raw code is not mV");

    if (cal_status == ESP_OK) ESP_ERROR_CHECK(adc_cali_delete_scheme_curve_fitting(cal));
    ESP_ERROR_CHECK(adc_oneshot_del_unit(adc));
}
