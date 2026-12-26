// Tensión de una celda por el ADC del ESP32-S3: divisor 100k/100k con interruptor.
// ADC_BAT en GPIO1 (ADC1, canal 0) y DIV_ON en GPIO2.
#include <Arduino.h>
#include <esp_adc/adc_cali.h>
#include <esp_adc/adc_cali_scheme.h>
#include <esp_adc/adc_oneshot.h>

const gpio_num_t DIV_ON = GPIO_NUM_2;
const float RATIO = (100.0 + 100.0) / 100.0;    // (arriba + abajo) / abajo
const int SETTLE_MS = 35;                       // 7 veces 50k x 100 nF = 35 ms
const int SAMPLES = 64;

adc_oneshot_unit_handle_t adc;
adc_cali_handle_t cali;

float batteryVolts() {
  digitalWrite(DIV_ON, HIGH);                   // conecta el divisor solo para medir
  delay(SETTLE_MS);                             // el condensador tiene que llenarse
  long sum = 0;
  for (int i = 0; i < SAMPLES; i++) {
    int raw = 0, mv = 0;
    ESP_ERROR_CHECK(adc_oneshot_read(adc, ADC_CHANNEL_0, &raw));
    ESP_ERROR_CHECK(adc_cali_raw_to_voltage(cali, raw, &mv));
    sum += mv;
  }
  digitalWrite(DIV_ON, LOW);
  return sum / (float)SAMPLES / 1000 * RATIO;   // el promedio quita ruido, no el error fijo
}

void setup() {
  Serial.begin(115200);
  pinMode(DIV_ON, OUTPUT);
  digitalWrite(DIV_ON, LOW);
  const adc_oneshot_unit_init_cfg_t unit = {.unit_id = ADC_UNIT_1, .clk_src = ADC_RTC_CLK_SRC_DEFAULT, .ulp_mode = ADC_ULP_MODE_DISABLE};
  ESP_ERROR_CHECK(adc_oneshot_new_unit(&unit, &adc));
  const adc_oneshot_chan_cfg_t channel = {.atten = ADC_ATTEN_DB_12, .bitwidth = ADC_BITWIDTH_12};
  ESP_ERROR_CHECK(adc_oneshot_config_channel(adc, ADC_CHANNEL_0, &channel));
  // La calibración de fábrica del chip: sin ella el error es mayor que +-50 mV.
  const adc_cali_curve_fitting_config_t fit = {.unit_id = ADC_UNIT_1, .chan = ADC_CHANNEL_0, .atten = ADC_ATTEN_DB_12, .bitwidth = ADC_BITWIDTH_12};
  ESP_ERROR_CHECK(adc_cali_create_scheme_curve_fitting(&fit, &cali));
}

void loop() {
  const float v = batteryVolts();
  // El +-50 mV del pin, visto desde la celda, se multiplica por el divisor.
  Serial.printf("celda: %.2f V (+-%.2f V)\n", v, 0.05 * RATIO);
  delay(5000);
}
