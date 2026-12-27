// POT-04 en ESP-IDF: el estado de un MCP73831 por su pin STAT de tres niveles, y el calor que tiene que sacar.
// STAT_3V en GPIO1 y USB_3V en GPIO2, cada uno por un divisor de 10k y 18k. PROG de 2k: 500 mA.
// La 2ACI termina al 7,5 % de esa corriente (37,5 mA) y recarga bajo 4,05 V: hoja DS20001984H, p. 26.
#include <esp_adc/adc_cali.h>
#include <esp_adc/adc_cali_scheme.h>
#include <esp_adc/adc_oneshot.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <stdio.h>

#define STAT ADC_CHANNEL_0
#define USB ADC_CHANNEL_1
static const float R_PROG = 2000;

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

static const char *state_of(int stat_mv, int usb_mv) {
    if (usb_mv < 2400) return "sin USB";         // menos de 3,75 V: el chip no arranca
    if (stat_mv < 500) return "cargando";        // STAT en bajo
    if (stat_mv > 2700) return "completa";       // STAT en alto
    return "sin celda";                          // STAT suelto: queda en el medio
}

void app_main(void) {
    const float amps = 1000 / R_PROG;
    printf("corriente pedida: %.0f mA\n", amps * 1000);
    for (int i = 0; i < 4; i++) printf("celda en %.1f V: %.2f W de calor\n", 3.0 + 0.4 * i, (5.0 - 3.0 - 0.4 * i) * amps);
    adc_start();
    const adc_cali_handle_t s = channel(STAT), u = channel(USB);
    while (true) {
        const int stat = millivolts(STAT, s, 16), usb = millivolts(USB, u, 16);
        printf("%s (STAT %d mV, USB %d mV)\n", state_of(stat, usb), stat, usb);
        vTaskDelay(pdMS_TO_TICKS(2000));
    }
}
