// Transceptor CAN SN65HVD230 en la ESP32-S3-DevKitC-1: TXD GPIO4, RXD GPIO5. 500 kbit/s; 120 ohm en cada punta del cable.
// Hacen falta dos placas: un nodo solo nunca recibe la confirmación. El TWAI va en cualquier pin.
#include <Arduino.h>
#include <driver/twai.h>

const uint32_t MINE = 0x101;                   // en la otra placa, 0x102

void setup() {
  Serial.begin(115200);
  const twai_general_config_t general = TWAI_GENERAL_CONFIG_DEFAULT(GPIO_NUM_4, GPIO_NUM_5, TWAI_MODE_NORMAL);
  const twai_timing_config_t timing = TWAI_TIMING_CONFIG_500KBITS();
  const twai_filter_config_t filter = TWAI_FILTER_CONFIG_ACCEPT_ALL();
  if (twai_driver_install(&general, &timing, &filter) != ESP_OK || twai_start() != ESP_OK) Serial.println("error: el CAN no parte");
  Serial.println("can: listo");
}

void loop() {
  static uint32_t next = 0;
  static uint8_t count = 0;
  twai_message_t m = {};
  if (twai_receive(&m, pdMS_TO_TICKS(20)) == ESP_OK && !m.rtr) {
    Serial.printf("llega %03lX:", (unsigned long)m.identifier);
    for (int i = 0; i < m.data_length_code; i++) Serial.printf(" %02X", m.data[i]);
    Serial.println();
  }
  if ((int32_t)(millis() - next) < 0) return;
  next = millis() + 1000;
  twai_status_info_t s;
  twai_get_status_info(&s);
  if (s.state == TWAI_STATE_BUS_OFF) {         // demasiados errores: se retiró solo
    Serial.println("error: fuera del bus. Revisa los cables, los 120 ohm y la otra placa");
    twai_initiate_recovery();
    return;
  }
  if (s.state == TWAI_STATE_STOPPED) twai_start();
  twai_message_t out = {};
  out.identifier = MINE;
  out.data_length_code = 1;
  out.data[0] = count++;
  if (twai_transmit(&out, pdMS_TO_TICKS(50)) != ESP_OK) Serial.println("error: no sale");
  else if (s.tx_error_counter > 0) Serial.println("nadie confirma");
}
