// Sensor de línea TCRT5000 en la ESP32-S3-DevKitC-1: AO GPIO1, DO GPIO4. Mide el blanco al partir: ponlo sobre el piso claro.
#include <Arduino.h>

const uint8_t AO = 1, DO_PIN = 4;

float readVolts() { return analogReadMilliVolts(AO) / 1000.0; }

float white = 0;

void setup() {
  Serial.begin(115200);
  pinMode(DO_PIN, INPUT);
  analogSetPinAttenuation(AO, ADC_11db);
  white = readVolts();
  Serial.print("linea: blanco en ");
  Serial.print(white, 2);
  Serial.println(" V");
}

void loop() {
  const float volts = readVolts();
  Serial.print(volts, 2);
  Serial.print(volts > white + 1.0 ? " V: linea negra" : " V: piso claro");
  Serial.println(digitalRead(DO_PIN) == HIGH ? " (DO en alto)" : " (DO en bajo)");
  delay(200);
}
