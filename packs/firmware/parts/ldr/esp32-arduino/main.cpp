// LDR en un divisor con la DevKitC-1: la LDR del 3V3 a GPIO1 (ADC1_CH0) y 10 kΩ a GND.
// analogReadMilliVolts() usa la calibración de fábrica del ADC.
#include <Arduino.h>

const int LDR_PIN = 1;
const uint32_t DARK_BELOW_MV = 1000;   // ajusta el umbral con tu LDR

void setup() {
  Serial.begin(115200);
  analogSetPinAttenuation(LDR_PIN, ADC_11db);
  Serial.println("luz con una LDR");
}

void loop() {
  const uint32_t mv = analogReadMilliVolts(LDR_PIN);
  Serial.printf("luz: %lu mV %s\n", (unsigned long)mv, mv < DARK_BELOW_MV ? "oscuro" : "claro");
  delay(300);
}
