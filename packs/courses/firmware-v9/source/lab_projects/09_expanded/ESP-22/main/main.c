#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>
#include "esp_adc/adc_oneshot.h"
#include "esp_adc/adc_cali.h"
#include "esp_adc/adc_cali_scheme.h"
#include "esp_err.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#define ADC_GPIO 1  // ADC1 CH0; GPIO4 -> CH3
void app_main(void) {
    adc_unit_t adc_unit;
    adc_channel_t channel;
    ESP_ERROR_CHECK(adc_oneshot_io_to_channel(ADC_GPIO, &adc_unit, &channel));
    if (adc_unit != ADC_UNIT_1) { ESP_LOGE("adc", "Use ADC1"); return; }
    adc_oneshot_unit_handle_t unit;
    adc_oneshot_unit_init_cfg_t uc={.unit_id=adc_unit};
    ESP_ERROR_CHECK(adc_oneshot_new_unit(&uc,&unit));
    adc_oneshot_chan_cfg_t cc={.atten=ADC_ATTEN_DB_12,
                              .bitwidth=ADC_BITWIDTH_DEFAULT};
    ESP_ERROR_CHECK(adc_oneshot_config_channel(unit,channel,&cc));
    adc_cali_handle_t cal=NULL;
    adc_cali_curve_fitting_config_t cfg={.unit_id=adc_unit,
        .chan=channel,.atten=ADC_ATTEN_DB_12,
        .bitwidth=ADC_BITWIDTH_DEFAULT};
    esp_err_t ce=adc_cali_create_scheme_curve_fitting(&cfg,&cal);
    if(ce!=ESP_OK) ESP_LOGW("adc","calibration unavailable");
    for (;;) {
        int raw=0,mv=0;
        esp_err_t e=adc_oneshot_read(unit,channel,&raw);
        if(e==ESP_OK) {
            if(cal && adc_cali_raw_to_voltage(cal,raw,&mv)==ESP_OK)
                ESP_LOGI("adc","raw=%d mv=%d",raw,mv);
            else ESP_LOGI("adc","raw=%d voltage unavailable",raw);
        } else ESP_LOGW("adc","read failed: %s",esp_err_to_name(e));
        vTaskDelay(pdMS_TO_TICKS(200));
    }
}
