// ESPA-02: UNO-03 (PWM) y UNO-05 (ADC) juntos, en Arduino-ESP32. Lee una entrada analógica y
// pone el brillo de un LED en proporción.
//
// Lo que cambia frente al Uno:
//   - ADC: 12 bits (0..4095) y no 10; el rango útil va hasta ~3,1 V con la atenuación de 11 dB,
//     y la curva no es lineal en los extremos. analogReadMilliVolts() usa la calibración de
//     fábrica del chip y da milivoltios mejor que una regla de tres. Usa pines del ADC1: el ADC2
//     lo ocupa el Wi-Fi.
//   - PWM: analogWrite() existe, pero por debajo es el periférico LEDC. Aquí se usa LEDC directo
//     para elegir la frecuencia (5 kHz) y la resolución (8 bits).
#include <Arduino.h>
#include "board_pins.h"

const uint32_t PWM_HZ = 5000;
const uint8_t PWM_BITS = 8;

void setup() {
  Serial.begin(115200);
  analogReadResolution(12);
  analogSetPinAttenuation(BOARD_ADC_PIN, ADC_11db);
  ledcAttach(BOARD_PWM_PIN, PWM_HZ, PWM_BITS);
  Serial.printf("ESPA-02 en %s: ADC GPIO%d (%s), PWM GPIO%d\n", BOARD_NAME, BOARD_ADC_PIN, BOARD_ADC_WHAT, BOARD_PWM_PIN);
}

void loop() {
  const int raw = analogRead(BOARD_ADC_PIN);            // 0..4095
  const uint32_t mv = analogReadMilliVolts(BOARD_ADC_PIN);
  uint32_t duty = (uint32_t)raw * 255 / 4095;            // 12 bits -> 8 bits
  if (BOARD_PWM_INVERT) duty = 255 - duty;               // LED activo en bajo (IM-V2)
  ledcWrite(BOARD_PWM_PIN, duty);
  Serial.printf("adc=%4d  %4lu mV  duty=%3lu\n", raw, (unsigned long)mv, (unsigned long)duty);
  delay(200);
}
