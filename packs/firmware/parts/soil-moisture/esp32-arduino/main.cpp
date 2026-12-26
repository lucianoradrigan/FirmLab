// Sensor capacitivo de humedad de suelo en la ESP32-S3-DevKitC-1: OUT GPIO1.
#include <Arduino.h>

const uint8_t OUT = 1;
const float DRY = 2.54, WATER = 1.27;          // volts en el aire y en un vaso de agua: mide los tuyos

void setup() {
  Serial.begin(115200);
  analogSetPinAttenuation(OUT, ADC_11db);
  Serial.println("suelo: listo");
}

void loop() {
  float volts = 0;
  for (uint8_t i = 0; i < 16; i++) volts += analogReadMilliVolts(OUT) / 1000.0;
  volts /= 16;
  const int percent = constrain((int)lround(100 * (DRY - volts) / (DRY - WATER)), 0, 100);
  Serial.print(volts, 2);
  Serial.print(" V humedad: ");
  Serial.print(percent);
  Serial.println(percent < 30 ? " %: riega" : " %");
  delay(500);
}
